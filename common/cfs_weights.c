/**
 * DevGovernor — Shared Linux CFS Priority Weights (common/cfs_weights.c)
 */
#include "cfs_weights.h"

/* Exact sched_prio_to_weight[] values from Linux kernel/sched/core.c */
static const unsigned int k_cfs_nice_to_weight[40] = {
    /* nice -20 */ 88761,
    /* nice -19 */ 71755,
    /* nice -18 */ 56483,
    /* nice -17 */ 46273,
    /* nice -16 */ 36291,
    /* nice -15 */ 29154,
    /* nice -14 */ 23254,
    /* nice -13 */ 18705,
    /* nice -12 */ 14949,
    /* nice -11 */ 11916,
    /* nice -10 */  9548,
    /* nice  -9 */  7620,
    /* nice  -8 */  6100,
    /* nice  -7 */  4904,
    /* nice  -6 */  3906,
    /* nice  -5 */  3121,
    /* nice  -4 */  2501,
    /* nice  -3 */  1991,
    /* nice  -2 */  1586,
    /* nice  -1 */  1277,
    /* nice   0 */  1024,
    /* nice  +1 */   820,
    /* nice  +2 */   655,
    /* nice  +3 */   526,
    /* nice  +4 */   423,
    /* nice  +5 */   335,
    /* nice  +6 */   272,
    /* nice  +7 */   215,
    /* nice  +8 */   172,
    /* nice  +9 */   137,
    /* nice +10 */   110,
    /* nice +11 */    87,
    /* nice +12 */    70,
    /* nice +13 */    56,
    /* nice +14 */    45,
    /* nice +15 */    36,
    /* nice +16 */    29,
    /* nice +17 */    23,
    /* nice +18 */    18,
    /* nice +19 */    15,
};

unsigned int devgov_nice_to_cfs_weight(int nice) {
    if (nice < -20) nice = -20;
    if (nice >  19) nice =  19;
    return k_cfs_nice_to_weight[nice + 20];
}

const char *devgov_priority_class_label(int nice) {
    if (nice < -10) return "REALTIME-ADJACENT (very high weight, nice < -10)";
    if (nice <   0) return "HIGH PRIORITY (nice < 0, boosted CPU share)";
    if (nice ==  0) return "STANDARD PRIORITY (nice 0, default Linux baseline)";
    if (nice <= 10) return "LOW / BACKGROUND (nice 1-10, reduced CPU share)";
    return "BATCH / IDLE (nice 11-19, minimal CPU share)";
}
