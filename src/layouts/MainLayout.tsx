import { motion, type PanInfo } from "framer-motion";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import BottomNavigation from "../components/BottomNavigation/BottomNavigation";
import UserProfileCard from "../components/UserProfileCard/UserProfileCard";
import PullToRefreshIndicator from "../components/PullToRefreshIndicator/PullToRefreshIndicator";
import { BOTTOM_NAV_TOTAL_HEIGHT } from "../constants/layout";
import { useTasks } from "../context/TaskContext";
import { TaskCompleteOverlay } from "../components/TaskCompleteOverlay/TaskCompleteOverlay";
import { useCallback, useEffect } from "react";
import { prefetchShopItems } from "../services/shopServices";
import { usePet } from "../context/PetContext";
import { useInventory } from "../context/InventoryContext";
import { useUserProfileContext } from "../context/UserProfileContext";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { preloadPetAssets, whenIdle } from "../utils/preloadPet";

const swipeRoutes = ["/", "/sanctuary", "/calendar", "/shop"];
const NAV_SWIPE_THRESHOLD = 60;
const NAV_SWIPE_VELOCITY = 500;
const HEADER_HEIGHT = 109; // matches pt-[109px] on <main>

function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { completion, dismissCompletion, refreshTasks } = useTasks();
  const { pet, refreshPet } = usePet();
  const { refresh: refreshInventory } = useInventory();
  const { refreshProfile } = useUserProfileContext();
  const currentIndex = swipeRoutes.indexOf(location.pathname);

  useEffect(() => {
    prefetchShopItems();
  }, []);

  // Warm up the 3D pet (code, capybara, and whatever it's wearing) in the background
  useEffect(() => {
    if (!pet) return;

    const equippedModelUrls = (pet.items ?? [])
      .filter((item) => item.isEquipped && item.shopItem.modelUrl)
      .map((item) => item.shopItem.modelUrl!);

    return whenIdle(() => preloadPetAssets(equippedModelUrls));
  }, [pet]);

  // Pull to refresh: only the data the current page shows (+ the header's profile).
  // Requests run in parallel; one failing doesn't stop the others.
  const refreshCurrentPage = useCallback(async () => {
    const jobs: Promise<unknown>[] = [refreshProfile()]; // the header is on every page

    switch (location.pathname) {
      case "/":
      case "/calendar":
        jobs.push(refreshTasks());
        break;
      case "/sanctuary":
        jobs.push(refreshPet(), refreshInventory());
        break;
      case "/shop":
        jobs.push(refreshPet(), refreshInventory());
        break;
    }

    await Promise.allSettled(jobs);
  }, [
    location.pathname,
    refreshTasks,
    refreshPet,
    refreshInventory,
    refreshProfile,
  ]);

  const { pull, isRefreshing, threshold } = usePullToRefresh(
    refreshCurrentPage,
    {
      enabled: !completion, // not while the reward overlay is open
    },
  );

  const goToPreviousPage = () => {
    const previousIndex =
      (currentIndex - 1 + swipeRoutes.length) % swipeRoutes.length;
    navigate(swipeRoutes[previousIndex]);
  };

  const goToNextPage = () => {
    const nextIndex = (currentIndex + 1) % swipeRoutes.length;
    navigate(swipeRoutes[nextIndex]);
  };

  function handleDragEnd(_: unknown, info: PanInfo) {
    const swipedLeft =
      info.offset.x < -NAV_SWIPE_THRESHOLD ||
      info.velocity.x < -NAV_SWIPE_VELOCITY;
    const swipedRight =
      info.offset.x > NAV_SWIPE_THRESHOLD ||
      info.velocity.x > NAV_SWIPE_VELOCITY;
    if (swipedLeft) goToNextPage();
    else if (swipedRight) goToPreviousPage();
  }

  return (
    <div className="main-layout min-h-screen">
      <header className="fixed top-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 bg-[#fcf8f2]">
        <UserProfileCard />
      </header>

      <PullToRefreshIndicator
        pull={pull}
        threshold={threshold}
        isRefreshing={isRefreshing}
        top={HEADER_HEIGHT}
      />

      <motion.main
        drag="x"
        dragDirectionLock // a downward pull never starts a sideways page swipe
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0}
        onDragEnd={handleDragEnd}
        className="page-content pt-[109px] touch-pan-y"
        style={{ paddingBottom: `calc(${BOTTOM_NAV_TOTAL_HEIGHT} + 1.5rem)` }}
      >
        <Outlet />
      </motion.main>

      <BottomNavigation onAddTask={() => navigate("/tasks/new")} />

      {completion && (
        <TaskCompleteOverlay
          key={completion.id}
          completion={completion}
          onDismiss={dismissCompletion}
        />
      )}
    </div>
  );
}

export default MainLayout;
