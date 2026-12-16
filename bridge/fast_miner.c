/*
 * Optional multi-threaded Bitcoin double-SHA256 burst miner for Dogfight '44.
 * Build: gcc -O3 -march=native -Wno-deprecated-declarations bridge/fast_miner.c -lcrypto -lpthread -o bridge/fast_miner
 *
 * Usage: fast_miner <header76_hex> <start_nonce> <max_hashes> <time_budget_ms> <threads>
 * Output: JSON line {"hashes":N,"bestNonce":U32,"bestHash":"64-char-big-endian-hex"}
 */
#include <openssl/sha.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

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

    SHA256_CTX mid;
    SHA256_Init(&mid);
    SHA256_Update(&mid, header76, 76);

    uint64_t deadline = budget_ms > 0 ? now_ns() + budget_ms * 1000000ULL : 0;

    pthread_t tids[32];
    worker_arg_t args[32];
    uint64_t per_thread = (max_hashes + (uint64_t)threads - 1) / (uint64_t)threads;

    for (int t = 0; t < threads; ++t) {
        args[t].midstate = mid;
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
