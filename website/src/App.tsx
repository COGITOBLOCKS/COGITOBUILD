import { useCogitaNetwork } from './hooks/useCogitaNetwork';
import { useTheme } from './hooks/useTheme';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { COGITA_PAGES } from './data/cogitaData';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { NetworkDashboard } from './components/NetworkDashboard';
import { HowItWorksSection } from './components/HowItWorksSection';
import { EcosystemSection } from './components/EcosystemSection';
import { TechnologySection } from './components/TechnologySection';
import { SeasonOneSection } from './components/SeasonOneSection';
import { StartMiningSection } from './components/StartMiningSection';
import { RoadmapSection } from './components/RoadmapSection';
import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { TrustSection } from './components/TrustSection';
import { Reveal } from './components/Reveal';
import { BeyondMiningSection } from './components/BeyondMiningSection';
import { DownloadWalletSection } from './components/DownloadWalletSection';
import { WhyParticipateSection } from './components/WhyParticipateSection';

export default function App() {
  const network = useCogitaNetwork();
  const { theme, toggleTheme } = useTheme();
  const { staticFallback, reason } = useAdaptivePerformance();

  return (
    <div className="relative min-h-screen bg-[var(--cg-bg)] text-[var(--cg-text)]">
      <div className="cg-atmosphere" aria-hidden="true" />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#e8175d] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      <Navbar theme={theme} onToggleTheme={toggleTheme} />

      <main id="main-content" className="relative z-10">
        <HeroSection
          network={network}
          theme={theme}
          staticFallback={staticFallback}
          fallbackReason={reason}
        />
        <Reveal><NetworkDashboard network={network} staticFallback={staticFallback} /></Reveal>
        <Reveal><TrustSection /></Reveal>
        <Reveal><HowItWorksSection network={network} /></Reveal>
        <Reveal><WhyParticipateSection /></Reveal>
        <Reveal><EcosystemSection /></Reveal>
        <Reveal><TechnologySection /></Reveal>
        <Reveal><SeasonOneSection /></Reveal>
        <Reveal><StartMiningSection /></Reveal>
        <Reveal><BeyondMiningSection /></Reveal>
        <Reveal><DownloadWalletSection /></Reveal>
        <Reveal><RoadmapSection /></Reveal>
        <Reveal><FaqSection /></Reveal>
      </main>

      <div className="relative z-10">
        <Footer network={network} />
      </div>

      {/* Mobile compact sticky telemetry + Start Mining bar (<= 52px height) */}
      <div className="cg-glass-strong fixed inset-x-3 bottom-3 z-40 flex h-[58px] items-center justify-between gap-3 rounded-2xl px-4 sm:hidden">
        <div className="flex min-w-0 items-center gap-2 font-mono text-xs tabular-nums">
          <span className="truncate font-semibold text-[var(--cg-text)]">
            {network.status ? `#${network.status.height.toLocaleString('en-US')}` : 'Testnet'}
          </span>
          <span className="text-[var(--cg-line)]" aria-hidden="true">·</span>
          <span className={network.offline ? 'text-[var(--cg-warn)]' : 'text-[var(--cg-good)]'}>
            {network.loading
              ? 'Connecting'
              : network.offline
                ? 'Reconnecting'
                : `${network.secondsLeft}s left`}
          </span>
        </div>
        <a
          href={COGITA_PAGES.mine}
          target="_blank"
          rel="noopener noreferrer"
          className="cg-btn-primary inline-flex min-h-[42px] shrink-0 items-center whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold"
        >
          Start Mining
        </a>
      </div>
    </div>
  );
}
