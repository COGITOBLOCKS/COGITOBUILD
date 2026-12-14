import { useCogitaNetwork } from './hooks/useCogitaNetwork';
import { useTheme } from './hooks/useTheme';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { COGITA_PAGES } from './data/cogitaData';
import { MotionProvider } from './motion/motion';
import { LatticeStage } from './lattice/LatticeStage';
import { Navbar, ChapterRail } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { ManifestoSection } from './components/ManifestoSection';
import { ProofSection } from './components/ProofSection';
import { CommitLab } from './components/CommitLab';
import { NetworkDashboard } from './components/NetworkDashboard';
import { AgentsSection } from './components/AgentsSection';
import { ValidatorsSection } from './components/ValidatorsSection';
import { PostQuantumSection } from './components/PostQuantumSection';
import { SeasonSection } from './components/SeasonSection';
import { RoadmapSection } from './components/RoadmapSection';
import { BeginSection } from './components/BeginSection';
import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { fmt } from './lib/format';

export default function App() {
  const network = useCogitaNetwork();
  const { theme, toggleTheme } = useTheme();
  const { staticFallback } = useAdaptivePerformance();

  return (
    <MotionProvider>
      <a href="#main-content" className="skip">
        Skip to the content
      </a>
      <LatticeStage theme={theme} tipHash={network.status?.tipHash ?? null} pulseKey={network.newBlockPulse} lowPower={staticFallback} />
      <Navbar network={network} theme={theme} onToggleTheme={toggleTheme} />
      <ChapterRail />

      <main id="main-content" className="relative z-[1]">
        <HeroSection network={network} />
        <ManifestoSection />
        <ProofSection network={network} />
        <CommitLab />
        <NetworkDashboard network={network} />
        <AgentsSection />
        <ValidatorsSection network={network} />
        <PostQuantumSection />
        <SeasonSection />
        <RoadmapSection />
        <BeginSection />
        <FaqSection />
      </main>
      <Footer network={network} />

      {/* Phones: the live round and the one action, always in reach. */}
      <div className="mbar" role="region" aria-label="Live round">
        <span className="t-data flex min-w-0 items-center gap-2 text-[var(--step-meta)]">
          <span className={`status ${network.offline ? 'warn' : 'live'}`}>
            <i />
          </span>
          <span className="truncate">
            {network.status ? `#${fmt(network.status.height)}` : 'Testnet'} ·{' '}
            {network.loading ? 'connecting' : network.offline ? 'reconnecting' : `${network.secondsLeft}s to commit`}
          </span>
        </span>
        <a className="act act-sm" href={COGITA_PAGES.mine}>
          Start mining
        </a>
      </div>
    </MotionProvider>
  );
}
