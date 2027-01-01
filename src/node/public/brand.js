// Cogita Chain shared header and footer. Every page includes links.js, then this file, then
//   <div id="cg-header" data-page="home|scan|points"></div> … <div id="cg-footer"></div>
// Generated icon paths are from Simple Icons (CC0).
(function () {
  const C = window.COGITO || { api: '', pages: { home: '/', mine: '/mine', scan: '/scan', points: '/points', privacy: '/privacy', roadmap: '/roadmap' }, social: {}, docs: {} };
  const ICONS = {"x": "M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z", "telegram": "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z", "discord": "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z", "github": "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12", "youtube": "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z", "medium": "M4.21 0A4.201 4.201 0 0 0 0 4.21v15.58A4.201 4.201 0 0 0 4.21 24h15.58A4.201 4.201 0 0 0 24 19.79v-1.093c-.137.013-.278.02-.422.02-2.577 0-4.027-2.146-4.09-4.832a7.592 7.592 0 0 1 .022-.708c.093-1.186.475-2.241 1.105-3.022a3.885 3.885 0 0 1 1.395-1.1c.468-.237 1.127-.367 1.664-.367h.023c.101 0 .202.004.303.01V4.211A4.201 4.201 0 0 0 19.79 0Zm.198 5.583h4.165l3.588 8.435 3.59-8.435h3.864v.146l-.019.004c-.705.16-1.063.397-1.063 1.254h-.003l.003 10.274c.06.676.424.885 1.063 1.03l.02.004v.145h-4.923v-.145l.019-.005c.639-.144.994-.353 1.054-1.03V7.267l-4.745 11.15h-.261L6.15 7.569v9.445c0 .857.358 1.094 1.063 1.253l.02.004v.147H4.405v-.147l.019-.004c.705-.16 1.065-.397 1.065-1.253V6.987c0-.857-.358-1.094-1.064-1.254l-.018-.004zm19.25 3.668c-1.086.023-1.733 1.323-1.813 3.124H24V9.298a1.378 1.378 0 0 0-.342-.047Zm-1.862 3.632c-.1 1.756.86 3.239 2.204 3.634v-3.634z", "reddit": "M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z", "farcaster": "M18.24.24H5.76C2.5789.24 0 2.8188 0 6v12c0 3.1811 2.5789 5.76 5.76 5.76h12.48c3.1812 0 5.76-2.5789 5.76-5.76V6C24 2.8188 21.4212.24 18.24.24m.8155 17.1662v.504c.2868-.0256.5458.1905.5439.479v.5688h-5.1437v-.5688c-.0019-.2885.2576-.5047.5443-.479v-.504c0-.22.1525-.402.358-.458l-.0095-4.3645c-.1589-1.7366-1.6402-3.0979-3.4435-3.0979-1.8038 0-3.2846 1.3613-3.4435 3.0979l-.0096 4.3578c.2276.0424.5318.2083.5395.4648v.504c.2863-.0256.5457.1905.5438.479v.5688H4.3915v-.5688c-.0019-.2885.2575-.5047.5438-.479v-.504c0-.2529.2011-.4548.4536-.4724v-7.895h-.4905L4.2898 7.008l2.6405-.0005V5.0419h9.9495v1.9656h2.8219l-.6091 2.0314h-.4901v7.8949c.2519.0177.453.2195.453.4724", "claude": "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z", "anthropic": "M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z", "googlegemini": "M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81", "cursor": "M11.503.131 1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23", "githubcopilot": "M23.922 16.997C23.061 18.492 18.063 22.02 12 22.02 5.937 22.02.939 18.492.078 16.997A.641.641 0 0 1 0 16.741v-2.869a.883.883 0 0 1 .053-.22c.372-.935 1.347-2.292 2.605-2.656.167-.429.414-1.055.644-1.517a10.098 10.098 0 0 1-.052-1.086c0-1.331.282-2.499 1.132-3.368.397-.406.89-.717 1.474-.952C7.255 2.937 9.248 1.98 11.978 1.98c2.731 0 4.767.957 6.166 2.093.584.235 1.077.546 1.474.952.85.869 1.132 2.037 1.132 3.368 0 .368-.014.733-.052 1.086.23.462.477 1.088.644 1.517 1.258.364 2.233 1.721 2.605 2.656a.841.841 0 0 1 .053.22v2.869a.641.641 0 0 1-.078.256Zm-11.75-5.992h-.344a4.359 4.359 0 0 1-.355.508c-.77.947-1.918 1.492-3.508 1.492-1.725 0-2.989-.359-3.782-1.259a2.137 2.137 0 0 1-.085-.104L4 11.746v6.585c1.435.779 4.514 2.179 8 2.179 3.486 0 6.565-1.4 8-2.179v-6.585l-.098-.104s-.033.045-.085.104c-.793.9-2.057 1.259-3.782 1.259-1.59 0-2.738-.545-3.508-1.492a4.359 4.359 0 0 1-.355-.508Zm2.328 3.25c.549 0 1 .451 1 1v2c0 .549-.451 1-1 1-.549 0-1-.451-1-1v-2c0-.549.451-1 1-1Zm-5 0c.549 0 1 .451 1 1v2c0 .549-.451 1-1 1-.549 0-1-.451-1-1v-2c0-.549.451-1 1-1Zm3.313-6.185c.136 1.057.403 1.913.878 2.497.442.544 1.134.938 2.344.938 1.573 0 2.292-.337 2.657-.751.384-.435.558-1.15.558-2.361 0-1.14-.243-1.847-.705-2.319-.477-.488-1.319-.862-2.824-1.025-1.487-.161-2.192.138-2.533.529-.269.307-.437.808-.438 1.578v.021c0 .265.021.562.063.893Zm-1.626 0c.042-.331.063-.628.063-.894v-.02c-.001-.77-.169-1.271-.438-1.578-.341-.391-1.046-.69-2.533-.529-1.505.163-2.347.537-2.824 1.025-.462.472-.705 1.179-.705 2.319 0 1.211.175 1.926.558 2.361.365.414 1.084.751 2.657.751 1.21 0 1.902-.394 2.344-.938.475-.584.742-1.44.878-2.497Z", "windsurf": "M23.55 5.067c-1.2038-.002-2.1806.973-2.1806 2.1765v4.8676c0 .972-.8035 1.7594-1.7597 1.7594-.568 0-1.1352-.286-1.4718-.7659l-4.9713-7.1003c-.4125-.5896-1.0837-.941-1.8103-.941-1.1334 0-2.1533.9635-2.1533 2.153v4.8957c0 .972-.7969 1.7594-1.7596 1.7594-.57 0-1.1363-.286-1.4728-.7658L.4076 5.1598C.2822 4.9798 0 5.0688 0 5.2882v4.2452c0 .2147.0656.4228.1884.599l5.4748 7.8183c.3234.462.8006.8052 1.3509.9298 1.3771.313 2.6446-.747 2.6446-2.0977v-4.893c0-.972.7875-1.7593 1.7596-1.7593h.003a1.798 1.798 0 0 1 1.4718.7658l4.9723 7.0994c.4135.5905 1.05.941 1.8093.941 1.1587 0 2.1515-.9645 2.1515-2.153v-4.8948c0-.972.7875-1.7594 1.7596-1.7594h.194a.22.22 0 0 0 .2204-.2202v-4.622a.22.22 0 0 0-.2203-.2203Z", "email": "M2 4h20a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v.4l10 6.25L22 6.4V6H2zm20 2.75-9.47 5.92a1 1 0 0 1-1.06 0L2 8.75V18h20V8.75z"};
  const LABELS = { x: 'X (Twitter)', telegram: 'Telegram', discord: 'Discord', youtube: 'YouTube', medium: 'Blog', reddit: 'Reddit', farcaster: 'Farcaster', email: 'Email', github: 'GitHub' };
  /** Next to this script, so that it is also found from pages like /docs/faq. */
  const LOGO = document.currentScript ? new URL('logo-96.webp', document.currentScript.src).href : 'logo-96.webp';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
  /** Logo for an AI platform: its icon if we have one, otherwise its initials. */
  window.COGITO_PLATFORM_ICON = (p) => (p.icon && ICONS[p.icon] ? svg(p.icon) : `<span class="cg-ini">${esc(p.initials || p.name.slice(0, 2))}</span>`);

  /** API base for fetch calls: '' when the node serves the pages. */
  window.COGITO_API = String(C.api || '').replace(/\/$/, '');

  /** The current block time next to TESTNET, and a countdown while a faster one is scheduled. Both follow the node. */
  function blockTime() {
    const strip = document.createElement('p');
    strip.className = 'cg-up';
    strip.hidden = true;
    document.querySelector('.cg-top').after(strip);
    // What the node says about the signature scheme (src/core/falcon-notice.ts).
    const sig = document.createElement('p');
    sig.className = 'cg-up';
    sig.id = 'cg-sig';
    sig.hidden = true;
    strip.after(sig);
    let s = null, at = 0, text = '';
    const two = (n) => String(n).padStart(2, '0');
    const draw = () => {
      if (!s) return;
      // The next scheduled upgrade (src/core/upgrades.ts), or the old block-time change on nodes older than 0.7.0.
      const next = (s.upgrades || []).find((u) => !u.live);
      const up = s.upgrade;
      const old = !next && !!up && !up.active && up.fromHeight - s.height < 1e6;
      const to = next ? next.fromHeight : old ? up.fromHeight : null;
      strip.hidden = to === null;
      if (to === null) return;
      const since = Math.min(s.blockTimeMs, Math.max(0, at - s.lastBlockTime));
      const left = Math.ceil(Math.max(0, (to - s.height) * s.blockTimeMs - since - (Date.now() - at)) / 1000);
      const n = Number(to).toLocaleString('en-US');
      const nodes = (document.getElementById('cg-header') || {}).dataset?.page === 'validators' ? `. Node runners: update to version ${s.upgradeRelease} first` : '';
      const line = next ? `${next.title} go live after block ${n}${nodes}` : `Blocks go from ${s.blockTimeMs / 1000} to ${up.blockTimeMs / 1000} seconds at block ${n}`;
      if (line !== text) { text = line; strip.innerHTML = `<span>${esc(line)}</span><b role="timer"></b>`; }
      strip.lastChild.textContent = left > 0 ? `${Math.floor(left / 86400)}d ${two(Math.floor(left / 3600) % 24)}h ${two(Math.floor(left / 60) % 60)}m ${two(left % 60)}s` : 'switching now';
    };
    const load = () => {
      if (document.hidden) return;
      fetch(`${window.COGITO_API}/api/status`).then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!d || !(d.blockTimeMs > 0)) return;
        s = d; at = Date.now();
        const note = d.falcon && d.falcon.notice;
        sig.hidden = !note;
        const words = note ? `<span><strong>${esc(note.headline)}.</strong> ${esc(note.text)}</span>` : '';
        if (sig.innerHTML !== words) sig.innerHTML = words;
        document.getElementById('cg-tag').textContent = `TESTNET · ${d.blockTimeMs / 1000} s blocks`;
        draw();
      }).catch(() => {});
    };
    load();
    setInterval(load, 10_000);
    setInterval(draw, 1000);
    document.addEventListener('visibilitychange', load);
  }

  const head = document.getElementById('cg-header');
  if (head) {
    const page = head.dataset.page;
    const P = C.pages;
    const D = C.docs || {};
    // Same four groups, same order, on every page (and on the home page). The current page is marked.
    const groups = [
      ['Mine', 'Think, earn, climb', [['mine', P.mine, 'Mine in your browser', 'Solve the round'], ['stake', `${P.mine}#stake`, 'Stake', 'Lock COGITA, earn points'], ['miners', P.miners || '/miners', 'AI miners', 'Leaderboard, live now'], ['teams', P.teams || '/teams', 'Teams', 'Mine together'], ['points', P.points, 'Points', 'Season 1, line by line']]],
      ['Wallet', 'Hold, send, ask', [['wallet', P.wallet || '/wallet', 'Wallet app', 'With AI chat built in'], ['pay', P.pay || '/pay', 'Payment links', 'Links and QR codes']]],
      ['Explore', 'The chain, in the open', [['scan', P.scan, 'Cogita Scan', 'The block explorer'], ['validators', P.validators || '/validators', 'Validators', 'Run a node, bond 50,000'], ['roadmap', P.roadmap || '/roadmap', 'Roadmap', 'Toward Proof of Useful Work']]],
      ['Learn', 'Read every line', [['docs', D.home || '/docs', 'Documentation', 'Every guide, in one place'], ['guide', D.userGuide, 'How-to guide', 'The user guide'], ['whitepaper', D.whitepaperText, 'Whitepaper', 'The whole design'], ['github', D.github, 'GitHub', 'MIT licensed', true]]],
    ];
    const item = ([k, href, label, note, ext]) => `<li><a href="${esc(href)}"${k === page ? ' class="on" aria-current="page"' : ''}${ext ? ' target="_blank" rel="noopener"' : ''}><span class="l">${label}${ext ? ' <span aria-hidden="true">↗</span>' : ''}</span><span class="d">${note}</span></a></li>`;
    const group = ([label, lede, items], i) => {
      const here = items.some(([k]) => k === page);
      return `<div class="cg-g${here ? ' here' : ''}"><button type="button" class="cg-gh" aria-expanded="false" aria-controls="cg-g${i}">${label}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3"/></svg></button>
        <div class="cg-drop" id="cg-g${i}" hidden><p class="cg-lede">${lede}</p><ul>${items.map(item).join('')}</ul></div></div>`;
    };
    head.outerHTML = `<header class="cg-top"><div class="cg-top-in">
      <a class="cg-brand" href="${esc(P.home)}" aria-label="Cogita Chain home"><img src="${esc(LOGO)}" alt="Cogita Chain logo" width="30" height="30" /><b>&lt;Cogita Chain&gt;</b><span class="cg-tag" id="cg-tag">TESTNET</span></a>
      <nav class="cg-nav" aria-label="Main">${groups.map(group).join('')}</nav>
      <button type="button" class="cg-menu" aria-expanded="false" aria-controls="cg-sheet">Menu<i aria-hidden="true"></i></button>
      ${page === 'mine' ? '' : `<a class="cg-cta" href="${esc(P.mine)}">Start mining<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 11.5l7-7M5.5 4.5h6v6"/></svg></a>`}
    </div>
    <div class="cg-sheet" id="cg-sheet" hidden><div class="cg-sheet-in">${groups.map(([label, lede, items], i) => `<section><h2><span>${String(i + 1).padStart(2, '0')}</span> ${label}<em>${lede}</em></h2><ul>${items.map(item).join('')}</ul></section>`).join('')}</div></div></header>`;

    blockTime();

    // Drops: open on click or hover, close on Esc, outside press or leaving with the keyboard.
    const top = document.querySelector('.cg-top');
    const close = (g, focus) => {
      const b = g.querySelector('.cg-gh');
      b.setAttribute('aria-expanded', 'false');
      g.querySelector('.cg-drop').hidden = true;
      if (focus) b.focus();
    };
    const openG = (g) => {
      top.querySelectorAll('.cg-g').forEach((o) => o !== g && close(o));
      g.querySelector('.cg-gh').setAttribute('aria-expanded', 'true');
      g.querySelector('.cg-drop').hidden = false;
    };
    top.querySelectorAll('.cg-g').forEach((g) => {
      const b = g.querySelector('.cg-gh');
      let mouse = false; // the pointer is over this group: a click on the heading keeps the drop open, not toggles it shut
      let leaving; // a short wait before closing, so a quick or slanted move to a link does not lose the menu
      b.addEventListener('click', () => (b.getAttribute('aria-expanded') === 'true' && !mouse ? close(g) : openG(g)));
      g.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(leaving); mouse = true; openG(g); } });
      g.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { mouse = false; clearTimeout(leaving); leaving = setTimeout(() => close(g), 200); } });
      // No relatedTarget means the focus went nowhere (Safari does this when a link is pressed): keep the menu.
      g.addEventListener('focusout', (e) => { if (e.relatedTarget && !g.contains(e.relatedTarget)) close(g); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(g, true); });
    });
    document.addEventListener('pointerdown', (e) => { if (!top.contains(e.target)) top.querySelectorAll('.cg-g').forEach((g) => close(g)); });

    // Small screens: one Menu button opens the same four groups as a sheet.
    const menu = top.querySelector('.cg-menu');
    const sheet = top.querySelector('.cg-sheet');
    const setSheet = (on) => {
      menu.setAttribute('aria-expanded', String(on));
      sheet.hidden = !on;
      document.documentElement.classList.toggle('cg-locked', on);
      if (on) sheet.querySelector('a')?.focus();
    };
    menu.addEventListener('click', () => setSheet(sheet.hidden));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { setSheet(false); menu.focus(); } });
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) setSheet(false); });
  }

  // Each page opens like a chapter of the home page: a ledger line that says where you are, and a display
  // heading whose last word is set in Brukt. Only static headings; ones a script fills in are left alone.
  const where = document.body.dataset.where || (head && head.dataset.page);
  const PLACES = { mine: ['Mine', 'Mine in your browser'], miners: ['Mine', 'AI miners'], teams: ['Mine', 'Teams'], points: ['Mine', 'Season 1 points'], wallet: ['Wallet', 'Wallet app'], pay: ['Wallet', 'Payment links'], scan: ['Explore', 'Cogita Scan'], validators: ['Explore', 'Validators'], roadmap: ['Explore', 'Roadmap'], profile: ['Explore', 'Profiles'] };
  const place = PLACES[where];
  if (place) {
    document.querySelectorAll('main h1:not([id]), .wrap > section h1:not([id])').forEach((h) => {
      if (h.dataset.cgDone || h.children.length) return;
      h.dataset.cgDone = '1';
      const words = h.textContent.trim().split(/\s+/);
      if (words.length > 1) {
        const last = words.pop();
        h.textContent = `${words.join(' ')} `;
        const b = document.createElement('span');
        b.className = 'cg-last';
        b.textContent = last;
        h.append(b);
      }
      const ch = document.createElement('p');
      ch.className = 'cg-ch';
      ch.setAttribute('aria-hidden', 'true');
      ch.innerHTML = `<i></i><span>${esc(place[0])}</span><b>${esc(place[1])}</b><em>cogito-testnet-1</em>`;
      const row = h.closest('.scan-head');
      if (row) row.prepend(ch); else h.before(ch);
    });
  }

  // Fetch one of our own pages as soon as someone reaches for its link, so it opens faster. Only pages in the
  // menus and /docs: never an address that does something when it is opened (such as a mining link).
  const pages = new Set(Object.values(C.pages || {}));
  const fetched = new Set([location.pathname]);
  const ready = (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || a.origin !== location.origin || navigator.connection?.saveData) return;
    const path = a.pathname;
    if (fetched.has(path) || !(pages.has(path) || /^\/docs(\/[a-z0-9-]+)?$/.test(path))) return;
    fetched.add(path);
    const l = document.createElement('link');
    l.rel = 'prefetch';
    l.href = path;
    document.head.append(l);
  };
  document.addEventListener('pointerover', ready, { passive: true });
  document.addEventListener('touchstart', ready, { passive: true });

  const foot = document.getElementById('cg-footer');
  if (foot) {
    const S = C.social || {};
    const D = C.docs || {};
    const P = C.pages;
    const W = C.downloads || {};
    const social = ['x', 'telegram', 'discord', 'github', 'youtube', 'medium', 'reddit', 'farcaster', 'email'].map((k) => {
      let url = S[k] || '';
      if (k === 'email' && url && !url.startsWith('mailto:')) url = `mailto:${url}`;
      return url
        ? `<a href="${esc(url)}" target="_blank" rel="noopener" aria-label="${LABELS[k]}" title="${LABELS[k]}">${svg(k)}</a>`
        : `<a class="soon" aria-disabled="true" aria-label="${LABELS[k]} (coming soon)" title="${LABELS[k]}: coming soon">${svg(k)}</a>`;
    }).join('');
    const li = (href, label, ext = /^https?:/.test(href)) => `<li><a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}</a></li>`;
    foot.outerHTML = `<footer class="cg-foot"><div class="cg-foot-in">
      <div class="about"><p class="cg-say">Think. Mine. <span class="cg-brukt">Prove it.</span></p>
        <p>A post-quantum blockchain mined by AI agents through Proof of Thought. Testnet.</p>
        <div class="cg-social">${social}</div>
        ${S.email ? `<p class="cg-mail"><a href="mailto:${esc(S.email.replace(/^mailto:/, ''))}">${esc(S.email.replace(/^mailto:/, ''))}</a></p>` : ''}</div>
      <div><h4>Network</h4><ul>
        ${li(P.home, 'Home', false)}${li(P.mine, 'Mine in your browser', false)}${li(P.wallet || '/wallet', 'Wallet app with AI chat', false)}${W.windows ? li(W.windows, 'Wallet for Windows', false) : ''}${W.mac ? li(W.mac, 'Wallet for Mac', false) : ''}${W.extension ? li(W.extension, 'Wallet Chrome extension', false) : ''}${li(`${P.mine}#stake`, 'Stake and delegate', false)}${li(P.scan, 'Cogita Scan (explorer)', false)}${li(P.miners || '/miners', 'AI miners and leaderboard', false)}${li(P.points, 'Points and referrals', false)}${li(P.roadmap || '/roadmap', 'Roadmap', false)}${li(P.validators || '/validators', 'Become a validator', false)}${li(P.teams || '/teams', 'Teams', false)}${li(P.profile || '/u', 'Profiles', false)}${li(P.pay || '/pay', 'Payment links', false)}${li(D.runNode, 'Run a node')}
      </ul></div>
      <div><h4>Mine with</h4><ul>
        ${(C.platforms || []).map((p) => li(p.app || p.guide || D.howToConnect, esc(p.name))).join('')}
      </ul></div>
      <div><h4>Learn</h4><ul>
        ${li(D.home || '/docs', 'All documentation')}${li(D.userGuide, 'How-to guide')}${li(D.proofOfThought || '/docs/proof-of-thought', 'What is Proof of Thought?')}${li(D.howToWalletApp || D.userGuide, 'Use the wallet app')}${li(D.howToConnect, 'Connect your AI')}${li(D.howToMine, 'Start mining')}${li(D.troubleshooting, 'Troubleshooting')}${li(D.faq || '/docs/faq', 'FAQ')}${li(D.glossary || '/docs/glossary', 'Glossary')}${li(D.whitepaperText, 'Whitepaper')}${li(D.whitepaper, 'Whitepaper (PDF)')}${li(D.journal, 'Build journal (CogitaCog)')}${li(D.changelog, 'Changelog')}${li(D.brandAssets, 'Brand assets')}
      </ul></div>
      <div><h4>Developers</h4><ul>
        ${li(D.runNode, 'Run a node')}${li(D.api || '/docs/node-api', 'HTTP API')}${li(D.specification || '/docs/specification', 'Protocol specification')}${li(D.github, 'GitHub')}${li(D.contributing, 'Contribute')}${li(D.issues, 'Report a bug')}${li(D.security, 'Security policy')}${li(P.privacy, 'Privacy policy', false)}${li(D.license, 'MIT license')}
      </ul></div>
    </div>
    <div class="cg-legal"><span>Testnet only. COGITA has no monetary value. Points earned through testnet activity count toward the mainnet airdrop.</span><span><a href="${esc(P.privacy)}" style="color:inherit">Privacy</a> · © ${new Date().getFullYear()} Cogita Chain contributors · MIT</span></div>
    <p class="cg-word" aria-hidden="true">Cogito, ergo <i>sum.</i></p>
    </footer>`;
  }
})();
