/**
 * DevGovernor — Shared Linux CFS Priority Weights (common/cfs_weights.h)
 *
 * Mirrors Linux kernel sched_prio_to_weight[40] (kernel/sched/core.c)
 * mapping POSIX nice values [-20, 19] to relative CFS scheduling weights.
 */
#ifndef DEVGOV_CFS_WEIGHTS_H
#define DEVGOV_CFS_WEIGHTS_H

/** Return the exact Linux CFS weight for nice in [-20, 19] (clamped). */
unsigned int devgov_nice_to_cfs_weight(int nice);

/** Return a human-readable priority class label for a nice value. */
const char *devgov_priority_class_label(int nice);

#endif /* DEVGOV_CFS_WEIGHTS_H */
