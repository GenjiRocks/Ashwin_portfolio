// Feature-detect native Popover API and load polyfill only when missing
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js");
}

// ==========================================
// 1. Two-State Color Scheme Toggle
// ==========================================
const colorMeta = document.querySelector('meta[name="color-scheme"]');
const themeToggle = document.getElementById("theme-toggle");
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function getSystemScheme() {
  return darkQuery.matches ? "dark" : "light";
}

function getRenderedScheme() {
  const content = colorMeta?.getAttribute("content");
  if (content === "light" || content === "dark") return content;
  return getSystemScheme();
}

function applyScheme(value) {
  if (!colorMeta) return;
  colorMeta.setAttribute("content", value ?? "light dark");
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const target = getRenderedScheme() === "dark" ? "light" : "dark";
    const system = getSystemScheme();

    const commitThemeChange = () => {
      try {
        if (target === system) {
          localStorage.removeItem("color-scheme");
          applyScheme("light dark");
        } else {
          localStorage.setItem("color-scheme", target);
          applyScheme(target);
        }
      } catch {
        applyScheme(target);
      }
    };

    const canAnimate =
      typeof document.startViewTransition === "function" &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

    if (!canAnimate) {
      commitThemeChange();
      return;
    }

    const rect = themeToggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(commitThemeChange);
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 750,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    });
  });
}

window.addEventListener("storage", (event) => {
  if (event.key === "color-scheme") {
    applyScheme(event.newValue ?? "light dark");
  }
});

// ==========================================
// 2. Responsive Navbar (Inline <-> Popover)
// ==========================================
const header = document.getElementById("site-header");
const headerInner = header?.querySelector(".header-inner");
const siteMenu = document.getElementById("site-menu");

if (header && headerInner && siteMenu) {
  let lastHeaderWidth = 0;

  const updateNavLayout = () => {
    const wasOpen = siteMenu.matches(":popover-open");
    const wasWide = header.classList.contains("is-wide");
    const currentWidth = header.clientWidth;

    // Avoid thrashing while collapsed unless the header grew
    if (!wasWide && currentWidth <= lastHeaderWidth && lastHeaderWidth !== 0) {
      return;
    }
    lastHeaderWidth = currentWidth;

    header.classList.add("is-measuring", "is-wide");
    siteMenu.removeAttribute("popover");

    const fits = headerInner.scrollWidth <= headerInner.clientWidth;

    header.classList.toggle("is-wide", fits);
    if (fits) {
      siteMenu.removeAttribute("popover");
    } else {
      siteMenu.setAttribute("popover", "auto");
      if (wasOpen) {
        try {
          siteMenu.showPopover();
        } catch {}
      }
    }

    requestAnimationFrame(() => {
      header.classList.remove("is-measuring");
    });
  };

  const navObserver = new ResizeObserver(updateNavLayout);
  navObserver.observe(header);
  navObserver.observe(siteMenu);
  updateNavLayout();

  // Close mobile popover when a section link is clicked
  siteMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      if (!header.classList.contains("is-wide") && siteMenu.matches(":popover-open")) {
        try {
          siteMenu.hidePopover();
        } catch {}
      }
    });
  });
}

// ==========================================
// 3. Scroll progress, portrait and career timeline
// ==========================================
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const sections = Array.from(document.querySelectorAll("main section[id]"));
const sectionLinks = document.querySelectorAll('.site-menu a[href^="#"]');
const hero = document.querySelector(".hero-visual");
const timeline = document.querySelector(".timeline");
const markers = Array.from(timeline.querySelectorAll(".timeline-marker"));
const years = document.querySelector(".career-years");

// The rolling year mirrors the end date on each card.
timeline.querySelectorAll(".timeline-date").forEach((date) => {
  const year = document.createElement("span");
  year.textContent = date.textContent.trim().slice(-4);
  years.append(year);
});

const clamp = (value) => Math.min(1, Math.max(0, value));
let frame;
let currentSection;

function updateScroll() {
  frame = null;
  // Read all geometry before changing styles. The moving layers are children
  // of the measured elements, so a transform never feeds into its own progress.
  const height = window.innerHeight;
  const maxScroll = document.documentElement.scrollHeight - height;
  const progress = clamp(window.scrollY / Math.max(1, maxScroll));
  const section = window.scrollY >= maxScroll - 1
    ? sections.at(-1)
    : sections.findLast((el) => el.getBoundingClientRect().top <= height * 0.35) ?? sections[0];

  const animate = !reducedMotion.matches;
  const heroProgress = animate ? clamp(window.scrollY / (hero.offsetTop + hero.offsetHeight)) : 0;
  const track = timeline.getBoundingClientRect();
  const cursor = height * 0.46 - track.top;
  const trackProgress = animate ? clamp(cursor / track.height) : 0;
  const activeIndex = animate ? markers.findLastIndex((marker) => {
    const center = marker.parentElement.offsetTop + marker.offsetTop + marker.offsetHeight / 2;
    return cursor >= center;
  }) : -1;

  if (currentSection !== section) {
    currentSection = section;
    sectionLinks.forEach((link) => {
      if (link.hash === `#${section.id}`) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  header.style.setProperty("--progress", progress);
  hero.style.setProperty("--travel", heroProgress);
  timeline.style.setProperty("--progress", trackProgress);
  years.style.setProperty("--index", Math.max(0, activeIndex));
  markers.forEach((marker, i) => {
    marker.classList.toggle("is-reached", i <= activeIndex);
    marker.classList.toggle("is-current", i === activeIndex);
  });
}

function requestScrollUpdate() {
  if (frame == null) frame = requestAnimationFrame(updateScroll);
}

window.addEventListener("scroll", requestScrollUpdate, { passive: true });
window.addEventListener("resize", requestScrollUpdate);
window.addEventListener("pageshow", requestScrollUpdate);
reducedMotion.addEventListener("change", requestScrollUpdate);
// Filtering projects or loading fonts can change progress without a scroll.
new ResizeObserver(requestScrollUpdate).observe(document.body);
updateScroll();

// ==========================================
// 4. Reveal fallback for browsers without view timelines
// ==========================================
if (!CSS.supports("(animation-timeline: view()) and (animation-range: entry 0% entry 50%)")) {
  const revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.remove("is-waiting");
        revealObserver.unobserve(entry.target);
      }
    }
  });

  document.querySelectorAll(".reveal").forEach((el) => {
    el.classList.add("is-waiting");
    revealObserver.observe(el);
  });
}

// ==========================================
// 5. Project Category Filter
// ==========================================
const filterButtons = document.querySelectorAll(".filter-btn");
const projectCards = document.querySelectorAll(".project-card");

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const filter = button.dataset.filter;

    filterButtons.forEach((btn) => {
      const active = btn === button;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    projectCards.forEach((card) => {
      const match = filter === "all" || card.dataset.category === filter;
      card.hidden = !match;
    });
  });
});

// ==========================================
// 6. Copy Email & Footer Year
// ==========================================
const copyEmailBtn = document.getElementById("copy-email-btn");
if (copyEmailBtn) {
  const labelSpan = copyEmailBtn.querySelector(".copy-label");
  const email = copyEmailBtn.dataset.email ?? "";
  const defaultText = labelSpan?.textContent ?? "";

  copyEmailBtn.addEventListener("click", async () => {
    if (!email || !labelSpan) return;
    try {
      await navigator.clipboard.writeText(email);
      labelSpan.textContent = "Copied to clipboard!";
      setTimeout(() => {
        labelSpan.textContent = defaultText;
      }, 2200);
    } catch {
      window.location.href = `mailto:${email}`;
    }
  });
}

const yearEl = document.getElementById("current-year");
if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}
