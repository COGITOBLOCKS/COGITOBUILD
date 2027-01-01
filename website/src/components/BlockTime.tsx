import type { CogitaStatus } from '../hooks/useCogitaNetwork';

/** The block time the network runs at now, as the node reports it: "8 s blocks". */
export const blockTimeLabel = (status: CogitaStatus) => `${String(status.blockTimeMs / 1000)} s blocks`;
