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
// 3. Scrollspy (Native + IntersectionObserver Fallback)
// ==========================================
const navLinks = Array.from(document.querySelectorAll(".site-menu a"));
const sections = Array.from(document.querySelectorAll("main section[id]"));

if (CSS.supports("scroll-target-group: auto")) {
  const syncAriaCurrent = () => {
    const currentLink = document.querySelector(".site-menu a:target-current");
    navLinks.forEach((link) => {
      link.setAttribute("aria-current", link === currentLink ? "true" : "false");
    });
  };
  syncAriaCurrent();
  document.addEventListener("scrollend", syncAriaCurrent);
} else if (sections.length > 0) {
  const spyObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute("id");
          navLinks.forEach((link) => {
            const isActive = link.getAttribute("href") === `#${id}`;
            link.classList.toggle("target-current", isActive);
            link.setAttribute("aria-current", isActive ? "true" : "false");
          });
        }
      }
    },
    { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
  );

  sections.forEach((section) => spyObserver.observe(section));
}

// ==========================================
// 4. Scroll Reveal Fallback
// ==========================================
if (
  !CSS.supports("(animation-timeline: view()) and (animation-range: entry)") &&
  window.matchMedia("(prefers-reduced-motion: no-preference)").matches
) {
  const revealItems = document.querySelectorAll(".reveal");
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 }
  );

  revealItems.forEach((el) => {
    el.classList.add("is-revealed-init");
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
