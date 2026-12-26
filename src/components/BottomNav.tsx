import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useSettings } from "../functions/settings";
import { adjacentSection } from "../functions/sectionSwipe";
import useSectionSwipe from "../hooks/useSectionSwipe";

const SECTIONS = [
  {
    to: "/journal",
    label: "Journal",
    icon: (
      <>
        <path d="M12 20h9" />
        <path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </>
    ),
  },
  {
    to: "/workouts",
    label: "Workouts",
    icon: (
      <>
        <path d="M6.5 6.5v11" />
        <path d="M17.5 6.5v11" />
        <path d="M3 9.5v5" />
        <path d="M21 9.5v5" />
        <path d="M6.5 12h11" />
      </>
    ),
  },
  {
    to: "/todos",
    label: "Todos",
    icon: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
  },
  {
    to: "/meals",
    label: "Meals",
    icon: (
      <>
        <path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2" />
        <path d="M7 2v20" />
        <path d="M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7" />
      </>
    ),
  },
];

// Whether the on-screen keyboard is probably up: a text field has focus on a
// touch screen. The tab bar steps aside then so the field keeps the room.
// Closing the keyboard (iOS's Done or the down arrow, Android's back) leaves
// the field focused, so the visual viewport says when it's gone: back to
// full height with a field still focused brings the bar back, and the
// keyboard coming up again over that same field hides it.
function useTyping() {
  const [typing, setTyping] = useState(false);
  useLayoutEffect(() => {
    const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    if (!touch) return;
    const editable = (el: Element | null) =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement &&
        !["button", "checkbox", "radio", "range", "submit", "file"].includes(
          el.type,
        )) ||
      (el instanceof HTMLElement && el.isContentEditable);
    const vv = window.visualViewport;
    // The viewport's height with no keyboard, the tallest seen at this width
    // (turning the phone starts over).
    let full = vv?.height ?? 0;
    let width = vv?.width ?? 0;
    // Whether the keyboard has been seen up since the field got focus.
    let shown = false;
    const keyboardUp = () => !!vv && vv.height < full - KEYBOARD_PX;
    const update = () => {
      const focused = editable(document.activeElement);
      if (!focused) shown = false;
      setTyping(focused);
    };
    update();
    // focusout fires before the next field gets focus, so wait a tick to
    // avoid flashing the bar between two fields.
    const later = () => setTimeout(update, 0);
    const onFocusIn = () => {
      shown = keyboardUp();
      update();
    };
    const onResize = () => {
      if (!vv) return;
      if (Math.abs(vv.width - width) > 1) {
        width = vv.width;
        full = vv.height;
      }
      // Pinch-zoom shrinks the viewport too; leave that alone.
      if (vv.scale > 1.01) return;
      if (!editable(document.activeElement)) {
        full = Math.max(full, vv.height);
        return;
      }
      if (keyboardUp()) {
        shown = true;
        setTyping(true);
      } else if (shown) {
        full = Math.max(full, vv.height);
        shown = false;
        setTyping(false);
      }
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", later);
    vv?.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", later);
      vv?.removeEventListener("resize", onResize);
    };
  }, []);
  return typing;
}

// How much shorter the visual viewport gets for it to count as the keyboard.
const KEYBOARD_PX = 120;

// Swiping sideways along the bar goes one section over, the same way as
// turning a page: finger to the left shows the next section, to the right
// the one before. A tap still opens the tab under it.
function useBarSwipe(enabled: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const drag = useRef<{ x: number; y: number } | null>(null);
  // A swipe ends with a click on the tab it started on; that one is ignored.
  const swallowClick = useRef(false);

  const bind = enabled
    ? {
        onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
          swallowClick.current = false;
          drag.current =
            e.touches.length === 1
              ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
              : null;
        },
        onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
          const d = drag.current;
          drag.current = null;
          const t = e.changedTouches[0];
          if (!d || !t) return;
          const dx = t.clientX - d.x;
          const dy = t.clientY - d.y;
          if (Math.abs(dx) < BAR_SWIPE_PX || Math.abs(dx) < Math.abs(dy))
            return;
          swallowClick.current = true;
          const to = adjacentSection(pathname, dx);
          if (to) navigate(to);
        },
        onTouchCancel: () => {
          drag.current = null;
        },
        style: { touchAction: "none" } as React.CSSProperties,
      }
    : {};

  const onClick = (e: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
  };

  return { bind, onClick };
}

// How far a finger moves along the bar to count as a swipe.
const BAR_SWIPE_PX = 30;

// The app's sections as tabs along the bottom of the screen, like a phone
// app. Its height goes into --safe-bottom so bottom bars, floating buttons and
// page padding stay above it.
export default function BottomNav() {
  const ref = useRef<HTMLElement>(null);
  const typing = useTyping();
  const [{ swipeSections }] = useSettings();
  useSectionSwipe(swipeSections);
  const slide = useBarSwipe(swipeSections);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typing) return;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty("--safe-bottom", `${el.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--safe-bottom");
    };
  }, [typing]);

  return createPortal(
    <nav
      ref={ref}
      aria-label="Sections"
      hidden={typing}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-base-content/10 bg-base-100 pb-[env(safe-area-inset-bottom)]"
    >
      <div
        className="mx-auto grid max-w-xl grid-cols-4"
        data-no-swipe
        {...slide.bind}
      >
        {SECTIONS.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={slide.onClick}
            className={({ isActive }) => {
              return `relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide transition active:scale-95 ${
                isActive
                  ? "text-primary"
                  : "text-base-content/50 dark:text-base-content/65 hover:text-base-content dark:hover:text-base-content"
              }`;
            }}
          >
            {({ isActive }) => {
              return (
                <>
                  {/* A short rule over the current tab, like the underline the
                    tabs had at the top. */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity ${
                      isActive ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={isActive ? 2.25 : 1.9}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {icon}
                  </svg>
                  {label}
                </>
              );
            }}
          </NavLink>
        ))}
      </div>
    </nav>,
    document.body,
  );
}
