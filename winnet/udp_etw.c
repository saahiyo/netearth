// A single real-time manifest session owned by the sampler. Only endpoint metadata
// and ETW byte counts cross the FFI. No trace file, packet payloads or DNS queries.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <evntrace.h>
#include <evntcons.h>
#include <stdint.h>
#include <stddef.h>
#include <string.h>

static const GUID network = {0x7dd42a49,0x5329,0x4832,{0x8d,0xfd,0x43,0xd9,0x79,0x15,0x3a,0x88}};
static WCHAR session_name[] = L"NetEarth.UDP";
enum { CAPACITY = 2048, IDLE_MS = 15000 };

typedef struct {
    uint32_t pid, v6;
    uint8_t local[16], peer[16], local_port[2], peer_port[2];
} Key;
typedef struct {
    Key key;
    uint32_t id;
    uint64_t sent, received;
} Row;
_Static_assert(sizeof(Key) == 44 && offsetof(Row, sent) == 48 && sizeof(Row) == 64, "udp.blood ABI");
typedef struct { Row row; ULONGLONG last; } Slot;
typedef struct { EVENT_TRACE_PROPERTIES p; WCHAR name[256]; } Properties;

static struct {
    TRACEHANDLE session, consumer;
    HANDLE thread;
    Slot slots[CAPACITY];
    uint32_t serial;
    uint64_t dropped;
} trace;
static SRWLOCK control = SRWLOCK_INIT, table = SRWLOCK_INIT;

// A fixed probe limit bounds callback work under load. Never evict another live
// flow or restart its counters when full. Search past expired entries for a match.
static void account(const Key *key, int send, uint32_t bytes, ULONGLONG now) {
    uint32_t hash = 2166136261u;
    for (size_t i = 0; i < sizeof(*key); ++i)
        hash = (hash ^ ((const uint8_t *)key)[i]) * 16777619u;
    AcquireSRWLockExclusive(&table);
    Slot *free_slot = NULL, *match = NULL;
    for (unsigned i = 0; i < 32; ++i) {
        Slot *slot = &trace.slots[(hash + i) % CAPACITY];
        if (!slot->row.id || now - slot->last >= IDLE_MS) {
            if (!free_slot) free_slot = slot;
            if (!slot->row.id) break;
        } else if (!memcmp(key, &slot->row.key, sizeof(*key))) {
            match = slot;
            break;
        }
    }
    if (!match && free_slot) {
        match = free_slot;
        memset(&match->row, 0, sizeof(Row));
        match->row.key = *key;
        if (++trace.serial == 0) ++trace.serial;
        match->row.id = trace.serial;
    }
    if (match) {
        match->last = now;
        if (send) match->row.sent += bytes;
        else match->row.received += bytes;
    } else ++trace.dropped;
    ReleaseSRWLockExclusive(&table);
}

static void WINAPI on_record(EVENT_RECORD *event) {
    const EVENT_HEADER *h = &event->EventHeader;
    const unsigned id = h->EventDescriptor.Id;
    if ((id != 42 && id != 43 && id != 58 && id != 59) ||
        h->EventDescriptor.Version != 0 || memcmp(&h->ProviderId, &network, sizeof(GUID))) return;
    // Manifest v0: PID, size, destination, source, destination port, source port.
    const uint8_t *p = event->UserData;
    const unsigned width = id >= 58 ? 16 : 4;
    const unsigned ports = 8 + 2 * width;
    if (!p || event->UserDataLength < ports + 4) return;
    const int send = id == 42 || id == 58;
    Key key = {0};
    uint32_t bytes;
    memcpy(&key.pid, p, 4);
    memcpy(&bytes, p + 4, 4);
    key.v6 = width == 16;
    memcpy(key.local, p + 8 + (send ? width : 0), width);
    memcpy(key.peer, p + 8 + (send ? 0 : width), width);
    memcpy(key.local_port, p + ports + (send ? 2 : 0), 2);
    memcpy(key.peer_port, p + ports + (send ? 0 : 2), 2);
    account(&key, send, bytes, GetTickCount64());
}

static DWORD WINAPI consume(void *unused) {
    (void)unused;
    TRACEHANDLE consumer = trace.consumer;
    return ProcessTrace(&consumer, 1, NULL, NULL);
}

static ULONG control_session(Properties *props, ULONG command) {
    memset(props, 0, sizeof(*props));
    props->p.Wnode.BufferSize = sizeof(*props);
    props->p.LoggerNameOffset = offsetof(Properties, name);
    return ControlTraceW(trace.session, NULL, &props->p, command);
}

// Called under control only after StartTrace succeeded. Never stop by name.
static void finish(void) {
    Properties props;
    control_session(&props, EVENT_TRACE_CONTROL_STOP);
    if (trace.consumer != INVALID_PROCESSTRACE_HANDLE) CloseTrace(trace.consumer);
    if (trace.thread) {
        WaitForSingleObject(trace.thread, INFINITE);
        CloseHandle(trace.thread);
    }
    trace.thread = NULL;
    trace.session = 0;
    trace.consumer = INVALID_PROCESSTRACE_HANDLE;
    memset(trace.slots, 0, sizeof(trace.slots));
    trace.dropped = 0;
}

uint32_t netearth_udp_start(void) {
    AcquireSRWLockExclusive(&control);
    if (trace.thread) {
        ReleaseSRWLockExclusive(&control);
        return ERROR_ALREADY_EXISTS;
    }
    Properties props = {0};
    props.p.Wnode.BufferSize = sizeof(props);
    props.p.Wnode.Flags = WNODE_FLAG_TRACED_GUID;
    props.p.Wnode.ClientContext = 1;
    props.p.LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
    props.p.FlushTimer = 1;
    props.p.LoggerNameOffset = offsetof(Properties, name);
    trace.consumer = INVALID_PROCESSTRACE_HANDLE;
    ULONG error = StartTraceW(&trace.session, session_name, &props.p);
    if (error == ERROR_SUCCESS) {
        // The IPv4 and IPv6 keywords also cover TCP. Request just the UDP IDs.
        // EVENT_FILTER_EVENT_ID with room for four IDs (absent in some MinGW headers).
        struct { BYTE include, reserved; USHORT count, ids[4]; } filter = {1, 0, 4, {42, 43, 58, 59}};
        EVENT_FILTER_DESCRIPTOR desc = {(ULONGLONG)(uintptr_t)&filter, sizeof(filter), 0x80000200};
        ENABLE_TRACE_PARAMETERS params = {0};
        params.Version = ENABLE_TRACE_PARAMETERS_VERSION_2;
        params.EnableFilterDesc = &desc;
        params.FilterDescCount = 1;
        error = EnableTraceEx2(trace.session, &network, EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                               TRACE_LEVEL_VERBOSE, 0x30, 0, 1000, &params);
        if (!error) {
            EVENT_TRACE_LOGFILEW log = {0};
            log.LoggerName = session_name;
            log.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
            log.EventRecordCallback = on_record;
            trace.consumer = OpenTraceW(&log);
            if (trace.consumer == INVALID_PROCESSTRACE_HANDLE) error = GetLastError();
        }
        if (!error) {
            trace.thread = CreateThread(NULL, 0, consume, NULL, 0, NULL);
            if (!trace.thread) error = GetLastError();
        }
        if (error) finish();
    }
    ReleaseSRWLockExclusive(&control);
    return error;
}

void netearth_udp_stop(void) {
    AcquireSRWLockExclusive(&control);
    if (trace.thread) finish();
    ReleaseSRWLockExclusive(&control);
}

// Called once per sample. The consumer never waits on Blood or the renderer.
uint32_t netearth_udp_read(uint8_t *out, size_t len, uint32_t *count, uint64_t *lost) {
    *count = 0;
    *lost = 0;
    AcquireSRWLockExclusive(&control);
    Properties props;
    ULONG error = ERROR_INVALID_HANDLE;
    if (trace.thread && WaitForSingleObject(trace.thread, 0) == WAIT_TIMEOUT)
        error = control_session(&props, EVENT_TRACE_CONTROL_QUERY);
    if (!error) {
        AcquireSRWLockShared(&table);
        ULONGLONG now = GetTickCount64();
        *lost = trace.dropped + props.p.EventsLost + props.p.RealTimeBuffersLost;
        for (unsigned i = 0; i < CAPACITY; ++i) {
            const Slot *slot = &trace.slots[i];
            if (!slot->row.id || now - slot->last >= IDLE_MS) continue;
            if (*count >= len / sizeof(Row)) { ++*lost; continue; }
            memcpy(out + (*count)++ * sizeof(Row), &slot->row, sizeof(Row));
        }
        ReleaseSRWLockShared(&table);
    }
    ReleaseSRWLockExclusive(&control);
    return error;
}
