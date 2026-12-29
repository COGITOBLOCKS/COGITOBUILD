import type { NetworkState } from '../hooks/useCogitaNetwork';

/** What the node says about the signature scheme, in its own words. Nothing while no change is planned. */
export function SignatureNotice({ network }: { network: NetworkState }) {
  const notice = network.status?.falcon?.notice;
  if (!notice) return null;
  return (
    <p className="blocktime" data-state={network.status?.falcon?.phase}>
      <span>
        <strong>{notice.headline}.</strong> {notice.text}
      </span>
    </p>
  );
}
