(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Staggered section reveals */
  const reveals = Array.from(document.querySelectorAll(".reveal"));
  if (reduced || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("visible"));
  } else {
    const groups = new Map();
    reveals.forEach((el) => {
      const parent = el.parentElement || document.body;
      if (!groups.has(parent)) groups.set(parent, 0);
      const index = groups.get(parent);
      el.style.transitionDelay = `${Math.min(index, 5) * 55}ms`;
      groups.set(parent, index + 1);
    });
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("visible");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -6% 0px" }
    );
    reveals.forEach((el) => revealObserver.observe(el));
  }

  /* 3D tilt for device stacks; pointer position drives rotateX/rotateY */
  const tilts = Array.from(document.querySelectorAll("[data-tilt]"));
  if (!reduced && window.matchMedia("(pointer: fine)").matches) {
    tilts.forEach((stage) => {
      let frame = null;
      let tx = 0;
      let ty = 0;
      stage.addEventListener("pointermove", (event) => {
        const rect = stage.getBoundingClientRect();
        tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
        ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = null;
          stage.style.setProperty("--tilt-x", `${(tx * 5.5).toFixed(2)}deg`);
          stage.style.setProperty("--tilt-y", `${(-ty * 4.5).toFixed(2)}deg`);
        });
      });
      stage.addEventListener("pointerleave", () => {
        if (frame) cancelAnimationFrame(frame);
        frame = null;
        stage.style.setProperty("--tilt-x", "0deg");
        stage.style.setProperty("--tilt-y", "0deg");
      });
    });
  }

  /* Artist photos from the dedicated artist-photo API */
  const artistStrip = document.querySelector(".artist-strip");
  const artistMarquee = document.getElementById("artistMarquee");
  if (artistMarquee) {
    const local = ["127.0.0.1", "localhost", "::1"].includes(location.hostname);
    const apiUrl = window.PEACH_ARTISTS_API
      || (local ? "http://127.0.0.1:8788/api/artists" : "assets/artists.json");
    const loadArtists = (url) => fetch(url, { headers: { Accept: "application/json" } })
      .then((response) => {
        if (!response.ok) throw new Error(`artist api ${response.status}`);
        return response.json();
      });
    loadArtists(apiUrl)
      .catch(() => loadArtists("assets/artists.json"))
      .then((data) => {
        const artists = (Array.isArray(data?.artists) ? data.artists : [])
          .filter((artist) => artist && typeof artist.name === "string" && typeof artist.image === "string");
        if (!artists.length) throw new Error("empty artist list");
        const fragment = document.createDocumentFragment();
        for (let copy = 0; copy < 3; copy += 1) {
          const set = document.createElement("div");
          set.className = "artist-set";
          if (copy > 0) set.setAttribute("aria-hidden", "true");
          artists.forEach((artist) => {
            const item = document.createElement("span");
            item.className = "artist-item";
            item.title = artist.name;
            item.setAttribute("role", "listitem");
            const img = document.createElement("img");
            img.src = artist.image;
            img.alt = copy === 0 ? artist.name : "";
            img.width = 64;
            img.height = 64;
            img.decoding = "async";
            img.referrerPolicy = "no-referrer";
            item.appendChild(img);
            set.appendChild(item);
          });
          fragment.appendChild(set);
        }
        artistMarquee.replaceChildren(fragment);
      })
      .catch(() => {
        if (artistStrip) artistStrip.classList.add("is-empty");
      });
  }

  /* Verified download counter */
  const downloadCounter = document.getElementById("downloadCounter");
  const downloadCount = document.getElementById("downloadCount");
  const downloadCountLabel = document.getElementById("downloadCountLabel");
  const downloadLink = document.getElementById("downloadApk");
  const downloadApi = ((downloadCounter && downloadCounter.dataset.api) || window.PEACH_API_BASE || "https://api.innertify.cloud:25571").replace(/\/+$/, "");
  let downloadCountRequest = null;

  const renderDownloadCount = (value) => {
    const count = Number(value);
    if (!Number.isInteger(count) || count < 0) return false;
    downloadCount.textContent = new Intl.NumberFormat("es-ES").format(count);
    downloadCountLabel.textContent = count === 1 ? "descarga verificada" : "descargas verificadas";
    downloadCounter.dataset.count = String(count);
    downloadCounter.classList.remove("is-unavailable");
    return true;
  };

  const loadDownloadCount = () => {
    if (!downloadCounter || !downloadCount || !downloadCountLabel) return Promise.resolve();
    if (downloadCountRequest) return downloadCountRequest;
    downloadCountRequest = fetch(`${downloadApi}/api/peach/downloads`, {
      headers: { Accept: "application/json" },
      cache: "no-store"
    })
      .then((response) => {
        if (!response.ok) throw new Error(`downloads ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (!data || typeof data.count !== "number" || !Number.isFinite(data.count) || data.count < 0) {
          throw new Error("invalid download count");
        }
        renderDownloadCount(data.count);
      })
      .catch(() => {
        if (!downloadCounter.dataset.count) {
          downloadCounter.classList.add("is-unavailable");
          downloadCount.textContent = "—";
          downloadCountLabel.textContent = "contador no disponible";
        }
      })
      .finally(() => { downloadCountRequest = null; });
    return downloadCountRequest;
  };

  if (downloadCounter && downloadCount && downloadCountLabel) {
    loadDownloadCount();
    window.addEventListener("focus", loadDownloadCount);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") loadDownloadCount();
    });
  }

  if (downloadLink) {
    downloadLink.addEventListener("click", async (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (downloadLink.dataset.preparing === "1") return;
      downloadLink.dataset.preparing = "1";
      downloadLink.setAttribute("aria-busy", "true");
      try {
        const response = await fetch(`${downloadApi}/api/peach/downloads/token`, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" }
        });
        if (!response.ok) throw new Error(`download token ${response.status}`);
        const payload = await response.json();
        if (!payload || typeof payload.url !== "string" || !payload.url) throw new Error("missing download url");
        [2500, 6000, 12000, 25000, 45000].forEach((delay) => setTimeout(loadDownloadCount, delay));
        window.location.assign(payload.url);
      } catch (error) {
        window.location.assign(downloadLink.getAttribute("href") || "Peach.apk");
      } finally {
        setTimeout(() => {
          delete downloadLink.dataset.preparing;
          downloadLink.removeAttribute("aria-busy");
        }, 2500);
      }
    });
  }

  /* Scroll progress and active nav link */
  const progress = document.getElementById("scrollProgress");
  const navLinks = Array.from(document.querySelectorAll(".nav-links a[href^='#']"));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);
  let raf = null;

  const updateScroll = () => {
    raf = null;
    if (progress) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progress.style.width = `${ratio * 100}%`;
    }
    if (sections.length) {
      let current = sections[0];
      const line = window.scrollY + window.innerHeight * 0.34;
      sections.forEach((section) => {
        if (section.offsetTop <= line) current = section;
      });
      navLinks.forEach((link) => {
        link.classList.toggle("active", link.getAttribute("href") === `#${current.id}`);
      });
    }
  };

  const scheduleScroll = () => {
    if (!raf) raf = requestAnimationFrame(updateScroll);
  };
  window.addEventListener("scroll", scheduleScroll, { passive: true });
  window.addEventListener("resize", scheduleScroll);
  updateScroll();
})();
