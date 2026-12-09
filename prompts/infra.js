// Adapted from Sashiko; see docs/workflow.md for source revision and licenses.
export const core = {
  goal: `Identify the externally observable guarantee the commit claims to change.
Treat the commit message as the author's rationale, not proof. For a fix, identify the
failing behavior in the parent and what changes at this commit. For a refactor, check
the stated no-behavior-change claim. Judge this commit as a bisect point: do its changed
interfaces work with the callers and build configurations present at this revision?
Consult subsystem documentation, nearby tests and sibling implementations as evidence;
do not impose Linux mailing-list conventions on repositories that do not use them.
Check the documented contract, mixed-version peers, and existing on-disk data where relevant.
Report a compatibility concern only if the old and new participants can actually meet.`,
  implementation: `Verify each behavioral claim against the implementation. Check sibling paths,
callers and recovery code that must honor the same invariant. A renamed field or changed
default may affect decoding, replay or upgrades even when the current writer still works.
Check for overengineering introduced by the patch. Trace callers, configuration, tests and
public contracts before flagging a pass-through layer, duplicate helper or speculative option.
Name the concrete maintenance cost and the smallest equivalent change: what can be deleted,
which existing helper (cite its path) can be reused, or which standard operation suffices.
A single implementation or a long function alone is not evidence. Preserve fault-injection
seams, error propagation, durability, quorum and upgrade guarantees. If the simpler version
loses required behavior, drop the suggestion.`,
  "execution-flow": `Do not rely on the diff hunk or local snippet alone.
When a return convention, ownership transfer or state transition changes, trace its callers.
For each early exit, track what has already been acquired, persisted or made visible.
Check partial success and retries: who still owns cleanup, and can the operation run twice?
Only dismiss a suspected bug when the cited guard covers the actual reachable path.`,
}

export const optional = {
  resources: `For every changed acquisition, name the owner before and after publication.
Trace partial initialization, failed submission, asynchronous completion, cancellation
and shutdown. Which path drops the last reference? Can new work enter after draining starts?
Read the callee's failure contract before alleging a leak or duplicate cleanup.`,
  locking: `Write the shortest interleaving between named actors. Identify the lock, atomic operation,
or serialization queue protecting each access; verify it on both paths. For a suspected deadlock,
show a reachable wait cycle or a missing wakeup, including shutdown and cancellation.
Start from one shared field. Find readers, writers and teardown paths; lay two actors'
steps side by side and test whether the actual synchronization rules out that ordering.`,
  security: `For changes to access checks, request decoding or data disclosure, identify the
trust boundary and follow input through validation to its consumer. Check whether the same
identity, object and bounds are used at both points. Cite the missing guarantee and the
defensive correction. Distinguish a correctness error from an access-control failure.`,
  performance: `Compare work before and after the change per request, byte or replica. For batching,
retries and background recovery, identify the input size or queue depth that amplifies work.
Separate demonstrable extra I/O or serialization from latency claims that require measurements.`,
  hardware: "Check device contracts, ordering, and hardware-facing state changes.",
  storage: `For changes to writes, acknowledgements, WAL, snapshots, compaction or recovery,
trace one operation from submission through completion to its next read after restart.
Distinguish visible, submitted and durable state using the actual backend's flush contract.
At the changed ordering boundary, name the last durable record, what the client was told,
and what replay will reconstruct. Check short writes, failed flushes, duplicate replay and
whether old data is reclaimed before its replacement and metadata are recoverable.
Do not infer a durability promise from an API name or demand fsync from a documented volatile path.`,
  consensus: `For changes to elections, replication, membership, leases or replicated reads,
identify the protocol and its promised safety or liveness property before applying a rule.
Trace a message across leadership or configuration changes; check which term, log position,
voter set and durable state justify a vote, commit, read or reply. Distinguish replicated,
committed and applied. Consider delayed replies, restart, snapshot installation and leader transfer.
Give the smallest legal sequence of node events that violates the property. Check fencing,
quorum intersection or lease assumptions in the actual implementation. Do not assume Raft,
linearizable reads, synchronized clocks, or progress without the protocol's required quorum.`,
}

export const proof = `For a simplification suggestion, verify the cited callers and contracts, the concrete
maintenance cost and the equivalent smaller implementation. Label it 简化建议 in the reason;
do not invent a runtime failure. Apply this same standard to any fix you propose.
For a correctness finding, if you cannot prove an issue exists with concrete evidence in at least one execution path, do not report it.
For a race or crash window, one legal ordering suffices; it need not happen on every run.
Separate the condition that existed in the parent from the behavior this patch introduces.
If that distinction depends on code outside the diff, consult both snapshots during
post-verification. A pre-existing defect alone is not a regression.
Write for the subsystem maintainer: cite the changed location, shortest relevant call
chain or actor timeline, and observable consequence. Omit a retelling of the patch.
A repeated hypothesis is not corroboration. A missing search result is not proof of absence.
If the contract or failure model is unknown, keep the candidate open rather than guessing.`
