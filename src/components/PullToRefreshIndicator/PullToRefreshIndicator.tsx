import { motion } from "framer-motion";
import capybaraLoader from "../../assets/capybara-loader.png";

interface PullToRefreshIndicatorProps {
  pull: number; // px pulled so far
  threshold: number; // px needed to trigger
  isRefreshing: boolean;
  top: number; // px from the top of the screen (just below the header)
}

function PullToRefreshIndicator({
  pull,
  threshold,
  isRefreshing,
  top,
}: PullToRefreshIndicatorProps) {
  if (pull <= 0 && !isRefreshing) return null;

  const progress = Math.min(1, pull / threshold);
  const isReady = progress >= 1;

  return (
    <div
      className="pointer-events-none fixed left-1/2 z-20 -translate-x-1/2"
      style={{ top: top + pull - 44 }} // slides down out from under the header
      aria-live="polite"
    >
      <motion.div
        className={`flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-md ring-2 transition-colors ${
          isReady ? "ring-[#41664E]" : "ring-black"
        }`}
        style={{ opacity: 0.4 + progress * 0.6 }}
        animate={{
          rotate: isRefreshing ? 0 : pull * 3,
          scale: isRefreshing ? 1 : 0.7 + progress * 0.3,
        }}
        transition={{ duration: isRefreshing ? 0.2 : 0 }}
      >
        <motion.img
          src={capybaraLoader}
          alt={isRefreshing ? "Refreshing" : "Pull to refresh"}
          className="h-full w-full rounded-full object-cover bg-[#FFEFD0]"
          animate={isRefreshing ? { rotate: 360 } : { rotate: 0 }}
          transition={
            isRefreshing
              ? {
                  rotate: {
                    repeat: Infinity,
                    duration: 0.9,
                    ease: "linear",
                  },
                }
              : { duration: 0 }
          }
        />
      </motion.div>
    </div>
  );
}

export default PullToRefreshIndicator;
