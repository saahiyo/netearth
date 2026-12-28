// Windows standalone regression and loopback benchmark. See docs/v0.5.0.md.
#include <winsock2.h>
#include <ws2tcpip.h>
#include <stdio.h>
#ifdef NDEBUG
#error "Build this test with assertions enabled"
#endif
#include <assert.h>
#include <inttypes.h>
#include "../winnet/udp_etw.c"

static Row rows[CAPACITY];
static FILE *report;
static uint64_t cpu(void) {
    FILETIME created, exited, kernel, user;
    assert(GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user));
    return ((uint64_t)kernel.dwHighDateTime << 32) + kernel.dwLowDateTime +
           ((uint64_t)user.dwHighDateTime << 32) + user.dwLowDateTime;
}

static void fixtures(void) {
    // One bidirectional flow, then a second peer on the same port.
    BYTE data[52] = {9,0,0,0, 100,0,0,0, 192,0,2,1, 10,0,0,1, 0,53, 0x12,0x34};
    EVENT_RECORD e = {0};
    e.EventHeader.ProviderId = network;
    e.UserData = data;
    e.UserDataLength = 28;
    e.EventHeader.EventDescriptor.Id = 42;
    on_record(&e);
    BYTE reply[] = {10,0,0,1, 192,0,2,1, 0x12,0x34, 0,53};
    memcpy(data + 8, reply, 12);
    e.EventHeader.EventDescriptor.Id = 43;
    on_record(&e);
    data[15]++;
    on_record(&e);
    e.UserDataLength = 19;
    on_record(&e);
    e.UserDataLength = 28;
    e.EventHeader.EventDescriptor.Version = 1;
    on_record(&e);
    e.EventHeader.EventDescriptor.Version = 0;
    e.EventHeader.EventDescriptor.Id = 10;
    on_record(&e);
    assert(trace.serial == 2);
    for (unsigned i = 0; i < CAPACITY; ++i) {
        Row *r = &trace.slots[i].row;
        if (!r->id) continue;
        assert(r->key.local[0] == 10 && r->key.local_port[0] == 0x12);
        assert(r->received == 100 && r->sent == (r->id == 1 ? 100u : 0u));
    }
    memset(data + 8, 0, 44);
    data[23] = 2; data[39] = 1; data[41] = 53; data[43] = 80;
    e.EventHeader.EventDescriptor.Id = 58;
    e.UserDataLength = 52;
    on_record(&e);
    data[23] = 1; data[39] = 2; data[41] = 80; data[43] = 53;
    e.EventHeader.EventDescriptor.Id = 59;
    on_record(&e);
    assert(trace.serial == 3);
    uint64_t start = cpu();
    for (int i = 0; i < 1000000; ++i) on_record(&e);
    double ms = (cpu() - start) / 10000.0;
    for (unsigned i = 0; i < CAPACITY; ++i) {
        Row *r = &trace.slots[i].row;
        if (r->id == 3) assert(r->key.v6 && r->sent == 100 && r->received == 100000100);
    }
    Key k = {0};
    ULONGLONG now = GetTickCount64();
    account(&k, 1, 8, now);
    account(&k, 1, 8, now + IDLE_MS - 1);
    assert(trace.serial == 4);
    account(&k, 1, 8, now + 2 * IDLE_MS - 1);
    assert(trace.serial == 5);
    for (k.pid = 1; k.pid <= CAPACITY * 2; ++k.pid) account(&k, 1, 8, now + 2 * IDLE_MS);
    assert(trace.dropped >= CAPACITY);
    printf("PASS synthetic v4/v6, direction, invalid records, expiry, saturation. 1M callbacks %.2f CPU ms\n",ms);
}

// Use the same pair throughout both measurements. Traffic stays on loopback.
typedef struct { SOCKET a, b; USHORT from, to; } Pair;
static Pair pair(int family) {
    Pair p = {0};
    p.a = socket(family, SOCK_DGRAM, 0);
    p.b = socket(family, SOCK_DGRAM, 0);
    SOCKADDR_STORAGE addr = {0};
    addr.ss_family = family;
    int n = family == AF_INET ? sizeof(SOCKADDR_IN) : sizeof(SOCKADDR_IN6);
    if (family == AF_INET) ((SOCKADDR_IN *)&addr)->sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    else ((SOCKADDR_IN6 *)&addr)->sin6_addr = in6addr_loopback;
    assert(bind(p.b, (SOCKADDR *)&addr, n) == 0);
    assert(getsockname(p.b, (SOCKADDR *)&addr, &n) == 0);
    p.to = ((SOCKADDR_IN *)&addr)->sin_port;
    assert(connect(p.a, (SOCKADDR *)&addr, n) == 0);
    assert(getsockname(p.a, (SOCKADDR *)&addr, &n) == 0);
    p.from = ((SOCKADDR_IN *)&addr)->sin_port;
    DWORD timeout = 1000;
    assert(!setsockopt(p.b, SOL_SOCKET, SO_RCVTIMEO, (char *)&timeout, sizeof(timeout)));
    return p;
}
static void traffic(Pair p) {
    char data[256] = {0};
    assert(send(p.a, data, sizeof(data), 0) == sizeof(data));
    assert(recv(p.b, data, sizeof(data), 0) == sizeof(data));
}

static uint32_t read_rows(void) {
    uint32_t count;
    uint64_t lost;
    DWORD err = netearth_udp_read((uint8_t *)rows, sizeof(rows), &count, &lost);
    if (err || lost) fprintf(report, "read=%lu loss=%" PRIu64 "\n", err, lost);
    return err ? 0 : count;
}

static int verify(Pair p, int v6, uint64_t expected) {
    uint32_t n = read_rows();
    int sent = 0, received = 0;
    for (unsigned i = 0; i < n; ++i) {
        Row *r = &rows[i];
        if ((int)r->key.v6 != v6) continue;
        int forward = !memcmp(r->key.local_port, &p.from, 2) && !memcmp(r->key.peer_port, &p.to, 2);
        int reverse = !memcmp(r->key.peer_port, &p.from, 2) && !memcmp(r->key.local_port, &p.to, 2);
        if (!forward && !reverse) continue;
        int pid_ok = r->key.pid == GetCurrentProcessId();
        fprintf(report, "v%d %s pid_match=%d sent=%" PRIu64 " received=%" PRIu64 "\n",
            v6 ? 6 : 4, forward ? "sender" : "receiver", pid_ok, r->sent, r->received);
        if (pid_ok && forward && r->sent == expected && !r->received) sent = 1;
        if (pid_ok && reverse && r->received == expected && !r->sent) received = 1;
    }
    return sent && received;
}

static unsigned measure(Pair a, Pair b, int active, int busy) {
    ULONGLONG start = GetTickCount64(), next = start + 1000;
    uint64_t initial = cpu();
    unsigned packets = 0;
    while (GetTickCount64() - start < 5000) {
        if (busy) {
            for (int i = 0; i < 50; ++i) { traffic(a); traffic(b); }
            packets += 100;
            Sleep(10);
        } else Sleep(100);
        if (GetTickCount64() >= next) {
            if (active) read_rows();
            next += 1000;
        }
    }
    ULONGLONG wall = GetTickCount64() - start;
    fprintf(report, "etw=%d load=%d packets=%u ms=%llu cpu_core=%.3f%%\n",
        active, busy, packets, (unsigned long long)wall, (cpu() - initial) / (100.0 * wall));
    fflush(report);
    return packets;
}

int main(int argc, char **argv) {
    if (argc == 1) { fixtures(); return 0; }
    if (strcmp(argv[1], "--loopback")) return 2;
    report = stdout;
    if (argc == 3 && !strcmp(argv[2], "--report")) {
        WCHAR path[MAX_PATH + 8];
        DWORD n = GetModuleFileNameW(NULL, path, MAX_PATH);
        if (!n || n >= MAX_PATH) return 2;
        wcscpy(path + n, L".txt");
        report = _wfopen(path, L"wx");
        if (!report) return 2;
    }
    WSADATA wd;
    if (WSAStartup(MAKEWORD(2,2), &wd)) return 2;
    Pair a = pair(AF_INET), b = pair(AF_INET6);
    DWORD err = netearth_udp_start();
    fprintf(report, "start=%lu\n", err);
    fflush(report);
    if (err) return 3;
    int collision = netearth_udp_start() == ERROR_ALREADY_EXISTS;
    measure(a, b, 1, 0);
    unsigned packets = measure(a, b, 1, 1);
    uint64_t expected = packets / 2 * 256;
    fprintf(report, "expected per direction and family=%" PRIu64 "\n", expected);
    int v4 = 0, v6 = 0;
    // ProcessTrace can deliver several final buffers after the sender stops.
    for (int second = 1; second <= 6 && !(v4 && v6); ++second) {
        Sleep(1000);
        fprintf(report, "drain second %d\n", second);
        v4 = verify(a, 0, expected);
        v6 = verify(b, 1, expected);
    }
    netearth_udp_stop();
    measure(a, b, 0, 1);
    measure(a, b, 0, 0);
    closesocket(a.a); closesocket(a.b); closesocket(b.a); closesocket(b.b);
    WSACleanup();
    fprintf(report, "collision_guard=%d v4=%d v6=%d\n", collision, v4, v6);
    return collision && v4 && v6 ? 0 : 4;
}
