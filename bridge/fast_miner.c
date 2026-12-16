/*
 * Optional multi-threaded Bitcoin double-SHA256 burst miner for Dogfight '44.
 * Automatically uses ARMv8 SHA-256 hardware crypto intrinsics when compiled on
 * ARM64 CPUs with SHA2 support (e.g. Raspberry Pi 5), and falls back to OpenSSL
 * on other architectures.
 *
 * Build:
 *   gcc -O3 -march=native -Wno-deprecated-declarations bridge/fast_miner.c -lcrypto -lpthread -o bridge/fast_miner
 *
 * Usage:
 *   fast_miner <header76_hex> <start_nonce> <max_hashes> <time_budget_ms> <threads>
 * Output:
 *   JSON line {"hashes":N,"bestNonce":U32,"bestHash":"64-char-big-endian-hex"}
 */
#if defined(__ARM_FEATURE_CRYPTO)
#include <arm_neon.h>
#else
#include <openssl/sha.h>
#endif

#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static uint64_t now_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

/* Compare two 32-byte little-endian hashes (MSB is byte 31). Returns <0 if a < b. */
static inline int cmp_hash_le(const uint8_t a[32], const uint8_t b[32]) {
    for (int i = 31; i >= 0; --i) {
        if (a[i] != b[i]) return (int)a[i] - (int)b[i];
    }
    return 0;
}

#if defined(__ARM_FEATURE_CRYPTO)

static const uint32_t SHA256_IV[8] = {
    0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
    0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u
};

static const uint32_t SHA256_K[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u,
    0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u,
    0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
    0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
    0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u,
    0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u,
    0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u,
    0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
    0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

static inline uint32_t read_be32(const uint8_t *p) {
    return ((uint32_t)p[0] << 24) |
           ((uint32_t)p[1] << 16) |
           ((uint32_t)p[2] << 8)  |
           (uint32_t)p[3];
}

static inline void write_be32(uint8_t *p, uint32_t v) {
    p[0] = (uint8_t)(v >> 24);
    p[1] = (uint8_t)(v >> 16);
    p[2] = (uint8_t)(v >> 8);
    p[3] = (uint8_t)(v);
}

#define SHA256_ROUND4(abcd, efgh, msg, k_idx)                     \
    do {                                                          \
        uint32x4_t _tmp = vaddq_u32((msg), vld1q_u32(SHA256_K + (k_idx))); \
        uint32x4_t _old = (abcd);                                 \
        (abcd) = vsha256hq_u32((abcd), (efgh), _tmp);             \
        (efgh) = vsha256h2q_u32((efgh), _old, _tmp);              \
    } while (0)

#define SHA256_SCHED4(w0, w1, w2, w3)                             \
    (w0) = vsha256su1q_u32(vsha256su0q_u32((w0), (w1)), (w2), (w3))

static inline void sha256_compress_arm(
    uint32x4_t *abcd_io,
    uint32x4_t *efgh_io,
    uint32x4_t m0,
    uint32x4_t m1,
    uint32x4_t m2,
    uint32x4_t m3
) {
    uint32x4_t abcd = *abcd_io;
    uint32x4_t efgh = *efgh_io;
    uint32x4_t abcd_save = abcd;
    uint32x4_t efgh_save = efgh;

    /* Rounds 0..15 */
    SHA256_ROUND4(abcd, efgh, m0,  0);
    SHA256_ROUND4(abcd, efgh, m1,  4);
    SHA256_ROUND4(abcd, efgh, m2,  8);
    SHA256_ROUND4(abcd, efgh, m3, 12);

    /* Rounds 16..31 */
    SHA256_SCHED4(m0, m1, m2, m3); SHA256_ROUND4(abcd, efgh, m0, 16);
    SHA256_SCHED4(m1, m2, m3, m0); SHA256_ROUND4(abcd, efgh, m1, 20);
    SHA256_SCHED4(m2, m3, m0, m1); SHA256_ROUND4(abcd, efgh, m2, 24);
    SHA256_SCHED4(m3, m0, m1, m2); SHA256_ROUND4(abcd, efgh, m3, 28);

    /* Rounds 32..47 */
    SHA256_SCHED4(m0, m1, m2, m3); SHA256_ROUND4(abcd, efgh, m0, 32);
    SHA256_SCHED4(m1, m2, m3, m0); SHA256_ROUND4(abcd, efgh, m1, 36);
    SHA256_SCHED4(m2, m3, m0, m1); SHA256_ROUND4(abcd, efgh, m2, 40);
    SHA256_SCHED4(m3, m0, m1, m2); SHA256_ROUND4(abcd, efgh, m3, 44);

    /* Rounds 48..63 */
    SHA256_SCHED4(m0, m1, m2, m3); SHA256_ROUND4(abcd, efgh, m0, 48);
    SHA256_SCHED4(m1, m2, m3, m0); SHA256_ROUND4(abcd, efgh, m1, 52);
    SHA256_SCHED4(m2, m3, m0, m1); SHA256_ROUND4(abcd, efgh, m2, 56);
    SHA256_SCHED4(m3, m0, m1, m2); SHA256_ROUND4(abcd, efgh, m3, 60);

    *abcd_io = vaddq_u32(abcd, abcd_save);
    *efgh_io = vaddq_u32(efgh, efgh_save);
}

typedef struct {
    uint32_t mid_abcd[4];
    uint32_t mid_efgh[4];
    uint32_t tail_words[3]; /* header76[64..75] as 3 big-endian u32 words */
    uint32_t start_nonce;
    uint32_t stride;
    uint64_t max_hashes;
    uint64_t deadline_ns;
    uint64_t done;
    uint32_t best_nonce;
    uint8_t best_hash[32]; /* internal little-endian byte order */
} worker_arg_t;

static void *worker_fn(void *arg) {
    worker_arg_t *w = (worker_arg_t *)arg;
    memset(w->best_hash, 0xFF, 32);
    w->best_nonce = w->start_nonce;
    w->done = 0;

    const uint32x4_t mid_abcd = vld1q_u32(w->mid_abcd);
    const uint32x4_t mid_efgh = vld1q_u32(w->mid_efgh);
    const uint32x4_t iv_abcd  = vld1q_u32(SHA256_IV);
    const uint32x4_t iv_efgh  = vld1q_u32(SHA256_IV + 4);

    /* Constant padding vectors for block 1 (80-byte = 640-bit message) */
    const uint32_t pad1_m1_arr[4] = {0x80000000u, 0u, 0u, 0u};
    const uint32_t pad1_m2_arr[4] = {0u, 0u, 0u, 0u};
    const uint32_t pad1_m3_arr[4] = {0u, 0u, 0u, 640u};
    const uint32x4_t b1_m1 = vld1q_u32(pad1_m1_arr);
    const uint32x4_t b1_m2 = vld1q_u32(pad1_m2_arr);
    const uint32x4_t b1_m3 = vld1q_u32(pad1_m3_arr);

    /* Constant padding vectors for block 2 (32-byte = 256-bit message) */
    const uint32_t pad2_m2_arr[4] = {0x80000000u, 0u, 0u, 0u};
    const uint32_t pad2_m3_arr[4] = {0u, 0u, 0u, 256u};
    const uint32x4_t b2_m2 = vld1q_u32(pad2_m2_arr);
    const uint32x4_t b2_m3 = vld1q_u32(pad2_m3_arr);

    const uint32_t base_m0_arr[4] = {
        w->tail_words[0], w->tail_words[1], w->tail_words[2], 0u
    };
    const uint32x4_t base_m0 = vld1q_u32(base_m0_arr);

    uint32_t nonce = w->start_nonce;
    uint32_t best_top = 0xFFFFFFFFu;
    const uint64_t chunk = 65536;

    while (w->done < w->max_hashes) {
        uint64_t lim = w->max_hashes - w->done;
        if (lim > chunk) lim = chunk;
        for (uint64_t i = 0; i < lim; ++i) {
            /* First SHA-256 block 1: tail(12B) || nonce_le(4B) || pad */
            uint32x4_t abcd1 = mid_abcd;
            uint32x4_t efgh1 = mid_efgh;
            uint32x4_t m0 = vsetq_lane_u32(__builtin_bswap32(nonce), base_m0, 3);
            sha256_compress_arm(&abcd1, &efgh1, m0, b1_m1, b1_m2, b1_m3);

            /* Second SHA-256: h1(32B) || pad */
            uint32x4_t abcd2 = iv_abcd;
            uint32x4_t efgh2 = iv_efgh;
            sha256_compress_arm(&abcd2, &efgh2, abcd1, efgh1, b2_m2, b2_m3);

            /* Fast early reject on most-significant 32 bits of LE hash (bytes 31..28) */
            uint32_t top = __builtin_bswap32(vgetq_lane_u32(efgh2, 3));
            if (__builtin_expect(top <= best_top, 0)) {
                uint32_t s[8];
                vst1q_u32(s, abcd2);
                vst1q_u32(s + 4, efgh2);
                uint8_t h2[32];
                for (int k = 0; k < 8; ++k) {
                    write_be32(h2 + k * 4, s[k]);
                }
                if (cmp_hash_le(h2, w->best_hash) < 0) {
                    memcpy(w->best_hash, h2, 32);
                    w->best_nonce = nonce;
                    best_top = top;
                }
            }
            nonce += w->stride;
        }
        w->done += lim;
        if (w->deadline_ns > 0 && now_ns() >= w->deadline_ns) break;
    }
    return NULL;
}

#else /* OpenSSL fallback for non-ARM-crypto CPUs */

typedef struct {
    SHA256_CTX midstate;
    uint32_t start_nonce;
    uint32_t stride;
    uint64_t max_hashes;
    uint64_t deadline_ns;
    uint64_t done;
    uint32_t best_nonce;
    uint8_t best_hash[32]; /* internal little-endian byte order */
} worker_arg_t;

static void *worker_fn(void *arg) {
    worker_arg_t *w = (worker_arg_t *)arg;
    memset(w->best_hash, 0xFF, 32);
    w->best_nonce = w->start_nonce;
    w->done = 0;

    uint32_t nonce = w->start_nonce;
    uint8_t h1[32], h2[32], nbuf[4];
    SHA256_CTX ctx;

    const uint64_t chunk = 8192;
    while (w->done < w->max_hashes) {
        uint64_t lim = w->max_hashes - w->done;
        if (lim > chunk) lim = chunk;
        for (uint64_t i = 0; i < lim; ++i) {
            nbuf[0] = (uint8_t)(nonce & 0xFF);
            nbuf[1] = (uint8_t)((nonce >> 8) & 0xFF);
            nbuf[2] = (uint8_t)((nonce >> 16) & 0xFF);
            nbuf[3] = (uint8_t)((nonce >> 24) & 0xFF);

            ctx = w->midstate;
            SHA256_Update(&ctx, nbuf, 4);
            SHA256_Final(h1, &ctx);
            SHA256(h1, 32, h2);

            if (cmp_hash_le(h2, w->best_hash) < 0) {
                memcpy(w->best_hash, h2, 32);
                w->best_nonce = nonce;
            }
            nonce += w->stride;
        }
        w->done += lim;
        if (w->deadline_ns > 0 && now_ns() >= w->deadline_ns) break;
    }
    return NULL;
}

#endif

static int hex_to_bytes(const char *hex, uint8_t *out, size_t len) {
    if (strlen(hex) != len * 2) return -1;
    for (size_t i = 0; i < len; ++i) {
        unsigned int v;
        if (sscanf(hex + i * 2, "%2x", &v) != 1) return -1;
        out[i] = (uint8_t)v;
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 6) {
        fprintf(stderr, "Usage: %s <header76_hex> <start_nonce> <max_hashes> <time_budget_ms> <threads>\n", argv[0]);
        return 1;
    }
    uint8_t header76[76];
    if (hex_to_bytes(argv[1], header76, 76) != 0) {
        fprintf(stderr, "Invalid 76-byte header hex\n");
        return 1;
    }
    uint32_t start_nonce = (uint32_t)strtoul(argv[2], NULL, 10);
    uint64_t max_hashes = strtoull(argv[3], NULL, 10);
    uint64_t budget_ms = strtoull(argv[4], NULL, 10);
    int threads = atoi(argv[5]);
    if (threads < 1) threads = 1;
    if (threads > 32) threads = 32;
    if (max_hashes < 1) max_hashes = 1;

#if defined(__ARM_FEATURE_CRYPTO)
    uint32_t b0[16];
    for (int i = 0; i < 16; ++i) {
        b0[i] = read_be32(header76 + i * 4);
    }
    uint32x4_t mid_abcd_v = vld1q_u32(SHA256_IV);
    uint32x4_t mid_efgh_v = vld1q_u32(SHA256_IV + 4);
    sha256_compress_arm(
        &mid_abcd_v, &mid_efgh_v,
        vld1q_u32(b0), vld1q_u32(b0 + 4), vld1q_u32(b0 + 8), vld1q_u32(b0 + 12)
    );
    uint32_t mid_abcd[4], mid_efgh[4];
    vst1q_u32(mid_abcd, mid_abcd_v);
    vst1q_u32(mid_efgh, mid_efgh_v);
    uint32_t tail_words[3] = {
        read_be32(header76 + 64),
        read_be32(header76 + 68),
        read_be32(header76 + 72)
    };
#else
    SHA256_CTX mid;
    SHA256_Init(&mid);
    SHA256_Update(&mid, header76, 76);
#endif

    uint64_t deadline = budget_ms > 0 ? now_ns() + budget_ms * 1000000ULL : 0;

    pthread_t tids[32];
    worker_arg_t args[32];
    uint64_t per_thread = (max_hashes + (uint64_t)threads - 1) / (uint64_t)threads;

    for (int t = 0; t < threads; ++t) {
#if defined(__ARM_FEATURE_CRYPTO)
        memcpy(args[t].mid_abcd, mid_abcd, sizeof(mid_abcd));
        memcpy(args[t].mid_efgh, mid_efgh, sizeof(mid_efgh));
        memcpy(args[t].tail_words, tail_words, sizeof(tail_words));
#else
        args[t].midstate = mid;
#endif
        args[t].start_nonce = start_nonce + (uint32_t)t;
        args[t].stride = (uint32_t)threads;
        args[t].max_hashes = per_thread;
        args[t].deadline_ns = deadline;
        pthread_create(&tids[t], NULL, worker_fn, &args[t]);
    }

    uint64_t total_done = 0;
    uint32_t best_nonce = start_nonce;
    uint8_t best_hash[32];
    memset(best_hash, 0xFF, 32);

    for (int t = 0; t < threads; ++t) {
        pthread_join(tids[t], NULL);
        total_done += args[t].done;
        if (cmp_hash_le(args[t].best_hash, best_hash) < 0) {
            memcpy(best_hash, args[t].best_hash, 32);
            best_nonce = args[t].best_nonce;
        }
    }

    /* Print big-endian display hex (reversed from internal LE) */
    char hex_be[65];
    for (int i = 0; i < 32; ++i) {
        sprintf(hex_be + i * 2, "%02x", best_hash[31 - i]);
    }
    hex_be[64] = '\0';

    printf("{\"hashes\":%llu,\"bestNonce\":%u,\"bestHash\":\"%s\"}\n",
           (unsigned long long)total_done, best_nonce, hex_be);
    return 0;
}
