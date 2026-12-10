/* WEbGO — 首页大图轮播（放在搜索框下方）
 *
 * 数据在 data/banners.json，每条可指定：
 *   art      插画风格（compass / blocks / waves / orbit / grid）
 *   accent   强调色，插画和按钮跟着它走
 *   kicker   上方小标签
 *   title    标题，可用 {cats} / {sites} 占位，运行时替换成实际数量
 *   desc     说明
 *   cta      按钮 { label, href }
 *
 * 插画是代码画的 SVG（矢量，跟随主题，不额外下载图片）。
 */

const ART_W = 520;
const ART_H = 300;

/** 每种插画都画在 520x300 的画布上，用 currentColor 之外的强调色 */
const ART = {
  /** 罗盘：同心圆 + 指针，呼应站点 logo */
  compass: (accent) => `
    <g fill="none" stroke="${accent}" stroke-width="1.6" opacity=".5">
      ${[70, 108, 146].map((r) => `<circle cx="260" cy="150" r="${r}"/>`).join("")}
    </g>
    <g stroke="${accent}" stroke-width="1.2" opacity=".28">
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const r1 = 146;
        const r2 = i % 3 === 0 ? 164 : 156;
        return `<line x1="${260 + Math.cos(a) * r1}" y1="${150 + Math.sin(a) * r1}"
                      x2="${260 + Math.cos(a) * r2}" y2="${150 + Math.sin(a) * r2}"/>`;
      }).join("")}
    </g>
    <path d="M260 44 L292 150 L260 256 L228 150 Z" fill="${accent}" opacity=".85"/>
    <path d="M260 44 L292 150 L260 150 Z" fill="${accent}" opacity=".55"/>
    <circle cx="260" cy="150" r="8" fill="none" stroke="${accent}" stroke-width="2"/>
    <circle cx="260" cy="150" r="3" fill="${accent}"/>`,

  /** 代码块：错落的圆角矩形，像目录卡片堆叠 */
  blocks: (accent) => {
    const cards = [
      [72, 62, 128, 84], [216, 44, 156, 104], [72, 162, 156, 96], [244, 164, 128, 94],
    ];
    return `
      <g>
        ${cards.map(([x, y, w, h], i) => `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"
                fill="${accent}" opacity="${0.1 + i * 0.07}"/>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"
                fill="none" stroke="${accent}" stroke-width="1.4" opacity=".45"/>`).join("")}
        <g stroke="${accent}" stroke-width="2.4" stroke-linecap="round" opacity=".6">
          <line x1="92" y1="86" x2="160" y2="86"/>
          <line x1="92" y1="106" x2="182" y2="106"/>
          <line x1="236" y1="70" x2="330" y2="70"/>
          <line x1="236" y1="90" x2="356" y2="90"/>
          <line x1="236" y1="110" x2="300" y2="110"/>
        </g>
      </g>`;
  },

  /** 波浪：层叠曲线，像片源与播放列表 */
  waves: (accent) => {
    const wave = (yOff, op) => {
      let d = `M -20 ${180 + yOff}`;
      for (let x = 0; x <= 560; x += 40) {
        d += ` Q ${x + 20} ${150 + yOff + Math.sin(x / 70) * 26}, ${x + 40} ${180 + yOff}`;
      }
      return `<path d="${d}" fill="none" stroke="${accent}" stroke-width="2" opacity="${op}"/>`;
    };
    return `
      ${wave(0, 0.55)}
      ${wave(30, 0.38)}
      ${wave(60, 0.24)}
      <circle cx="392" cy="96" r="46" fill="${accent}" opacity=".14"/>
      <circle cx="392" cy="96" r="46" fill="none" stroke="${accent}" stroke-width="1.6" opacity=".5"/>
      <path d="M382 76 L414 96 L382 116 Z" fill="${accent}" opacity=".85"/>`;
  },

  /** 轨道：绕圈的点，像闲逛的路径 */
  orbit: (accent) => `
    <g fill="none" stroke="${accent}" stroke-width="1.4" opacity=".4">
      <ellipse cx="260" cy="150" rx="176" ry="64" transform="rotate(-18 260 150)"/>
      <ellipse cx="260" cy="150" rx="176" ry="64" transform="rotate(22 260 150)"/>
      <circle cx="260" cy="150" r="58"/>
    </g>
    <circle cx="260" cy="150" r="20" fill="${accent}" opacity=".85"/>
    ${[[436, 92], [96, 208], [312, 246], [156, 62]]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${5 + i}" fill="${accent}" opacity="${0.7 - i * 0.12}"/>`)
      .join("")}`,

  /** 网格：等距网格 + 高亮点，像收录记录 */
  grid: (accent) => {
    const dots = [];
    for (let x = 84; x <= 436; x += 44) {
      for (let y = 54; y <= 246; y += 48) {
        dots.push([x, y]);
      }
    }
    return `
      <g stroke="${accent}" stroke-width="1" opacity=".22">
        ${dots.map(([x]) => `<line x1="${x}" y1="54" x2="${x}" y2="246"/>`).join("")}
        ${Array.from({ length: 5 }, (_, i) => {
          const y = 54 + i * 48;
          return `<line x1="84" y1="${y}" x2="436" y2="${y}"/>`;
        }).join("")}
      </g>
      ${dots
        .filter((_, i) => i % 5 === 0)
        .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${3 + (i % 3)}" fill="${accent}" opacity="${0.75 - (i % 4) * 0.12}"/>`)
        .join("")}`;
  },
};

function artSvg(kind, accent) {
  const draw = ART[kind] || ART.compass;
  return `<svg class="banner-art" viewBox="0 0 ${ART_W} ${ART_H}" aria-hidden="true" focusable="false">
    ${draw(accent)}
  </svg>`;
}

export function createBanner(banners, { data } = {}) {
  const items = (banners?.items || []).filter((b) => b && b.title);
  if (!items.length) return null;

  const total = data
    ? {
        cats: data.categories.length,
        sites: data.categories.reduce((n, c) => n + c.sites.length, 0),
      }
    : { cats: "", sites: "" };

  const fill = (text = "") =>
    String(text).replace(/\{cats\}/g, total.cats).replace(/\{sites\}/g, total.sites);

  return { items: items.map((b) => ({ ...b, title: fill(b.title), desc: fill(b.desc) })) };
}

export function renderBanner(el, items, { reduceMotion = false } = {}) {
  if (!el || !items.length) return;

  const slidesHtml = items
    .map(
      (b, i) => `
      <article class="banner-slide${i === 0 ? " on" : ""}" data-index="${i}"
               aria-roledescription="slide" aria-label="${i + 1} / ${items.length}"
               ${i === 0 ? "" : 'aria-hidden="true"'}>
        <div class="banner-copy">
          <span class="banner-kicker">${b.kicker || ""}</span>
          <h2 class="banner-title">${b.title}</h2>
          <p class="banner-desc">${b.desc || ""}</p>
          ${b.cta ? `<a class="banner-cta" href="${b.cta.href}">${b.cta.label}</a>` : ""}
        </div>
        <div class="banner-figure" style="--banner-accent:${b.accent || "#0070f3"}">
          ${artSvg(b.art, b.accent || "#0070f3")}
        </div>
      </article>`
    )
    .join("");

  el.innerHTML = `
    <div class="banner-inner">
      <div class="banner-viewport">${slidesHtml}</div>
    <div class="banner-rail">
      <button class="banner-btn" type="button" data-banner-prev aria-label="上一张">${icon("arrow-left")}</button>
      <div class="banner-dots" role="tablist" aria-label="轮播页">
        ${items
          .map(
            (_, i) =>
              `<button class="banner-dot${i === 0 ? " on" : ""}" type="button" role="tab"
                       aria-selected="${i === 0}" aria-label="第 ${i + 1} 张" data-banner-dot="${i}"></button>`
          )
          .join("")}
      </div>
        <button class="banner-btn" type="button" data-banner-next aria-label="下一张">${icon("arrow-right")}</button>
      </div>
    </div>`;

  const slides = [...el.querySelectorAll(".banner-slide")];
  const dots = [...el.querySelectorAll("[data-banner-dot]")];
  let current = 0;
  let timer = null;

  function go(next) {
    const index = (next + items.length) % items.length;
    if (index === current) return;
    slides[current].classList.remove("on");
    slides[current].setAttribute("aria-hidden", "true");
    dots[current].classList.remove("on");
    dots[current].setAttribute("aria-selected", "false");

    current = index;
    slides[current].classList.add("on");
    slides[current].removeAttribute("aria-hidden");
    dots[current].classList.add("on");
    dots[current].setAttribute("aria-selected", "true");
  }

  function play() {
    if (reduceMotion) return;
    stop();
    timer = setInterval(() => go(current + 1), 5200);
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  el.querySelector("[data-banner-prev]")?.addEventListener("click", () => {
    go(current - 1);
    play();
  });
  el.querySelector("[data-banner-next]")?.addEventListener("click", () => {
    go(current + 1);
    play();
  });
  dots.forEach((dot) =>
    dot.addEventListener("click", () => {
      go(Number(dot.dataset.bannerDot));
      play();
    })
  );

  // 鼠标悬停 / 键盘聚焦时暂停，避免正在读的时候被切走
  el.addEventListener("mouseenter", stop);
  el.addEventListener("mouseleave", play);
  el.addEventListener("focusin", stop);
  el.addEventListener("focusout", play);

  // 页面在后台时不空转
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else play();
  });

  // 左右方向键切换（只在轮播获得焦点时生效，不抢搜索框的键）
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") {
      go(current - 1);
      play();
    } else if (e.key === "ArrowRight") {
      go(current + 1);
      play();
    }
  });

  play();
}

// 复用的图标拼接（避免把 core.js 整个引进来形成循环依赖）
function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="assets/vendor/icons.svg#i-${name}"></use></svg>`;
}
