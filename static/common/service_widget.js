(function () {
  if (document.getElementById("globalServiceStatusBtn")) return;

  // 1. 注入全局右上角悬浮样式（不依赖任何 Tailwind 或页面原有 CSS）
  const style = document.createElement("style");
  style.id = "globalServiceWidgetStyle";
  style.textContent = `
    .global-service-btn {
      position: fixed;
      top: 14px;
      right: 20px;
      z-index: 9999;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 14px;
      border-radius: 999px;
      border: 1px solid #d1fae5;
      background-color: rgba(236, 253, 245, 0.96);
      color: #065f46;
      font-size: 13px;
      font-weight: 550;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      backdrop-filter: blur(8px);
      transition: all 0.2s ease;
      user-select: none;
    }
    .global-service-btn:hover:not(:disabled) {
      filter: brightness(0.96);
      transform: translateY(-1px);
    }
    .global-service-btn.stopped {
      border-color: #fecaca;
      background-color: #fef2f2;
      color: #991b1b;
      cursor: default;
    }
    .global-service-gear {
      width: 17px;
      height: 17px;
      flex-shrink: 0;
      transform-origin: center center;
    }
    .global-service-btn.running .global-service-gear {
      color: #10b981;
      animation: global-gear-spin 6s linear infinite;
    }
    .global-service-btn.stopped .global-service-gear {
      color: #ef4444;
      animation: global-gear-spin 6s linear infinite;
      animation-play-state: paused;
    }
    @keyframes global-gear-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    /* 中等屏宽下为顶部导航栏右侧预留安全间距，避免悬浮按钮遮挡操作按钮（兼容 1280px 导航页与 1600px 个股模型页） */
    @media (min-width: 641px) and (max-width: 1620px) {
      body > header > div {
        padding-right: max(2rem, calc(158px - max(0px, (100vw - 1280px) / 2))) !important;
      }
    }
    @media (min-width: 641px) and (max-width: 1940px) {
      #valuationWorkbenchApp > header > div {
        padding-right: max(2rem, calc(158px - max(0px, (100vw - 1600px) / 2))) !important;
      }
    }
    /* 窄屏下自动移至右下角，避免挤压顶部标题与按钮 */
    @media (max-width: 640px) {
      .global-service-btn {
        top: auto;
        bottom: 16px;
        right: 16px;
      }
    }
  `;
  document.head.appendChild(style);

  // 2. 创建按钮并挂载到页面右上角
  const btn = document.createElement("button");
  btn.id = "globalServiceStatusBtn";
  btn.type = "button";
  btn.className = "global-service-btn running";
  btn.title = "点击停止本地服务";
  btn.innerHTML = `
    <svg class="global-service-gear" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.3.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/>
    </svg>
    <span id="globalServiceStatusText">服务运行中</span>
  `;
  document.body.appendChild(btn);

  const textEl = document.getElementById("globalServiceStatusText");
  let isRunning = true;
  let isShuttingDown = false;
  let heartbeatTimer = null;
  let heartbeatFailures = 0;

  function stopHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function setStoppedUI(msg = "服务已停止") {
    isRunning = false;
    stopHeartbeat();
    btn.classList.remove("running");
    btn.classList.add("stopped");
    textEl.textContent = msg;
    btn.title = "后台服务已关闭，下次使用请重新双击启动脚本";
    btn.disabled = true;
  }

  function startHeartbeat() {
    stopHeartbeat();
    // 每 2.5 秒发送一次心跳：多标签页场景下关闭其中一个标签页时，其余标签页会自动取消 5 秒关机倒计时
    heartbeatTimer = setInterval(() => {
      if (!isRunning || isShuttingDown) return;
      fetch("/api/service/heartbeat", { method: "POST" })
        .then(res => {
          if (!res.ok) throw new Error();
          heartbeatFailures = 0;
        })
        .catch(() => {
          heartbeatFailures += 1;
          if (heartbeatFailures >= 2 && isRunning) {
            setStoppedUI("服务已停止");
          }
        });
    }, 2500);
  }

  // 点击齿轮：立刻关闭后台服务
  btn.addEventListener("click", async () => {
    if (!isRunning || isShuttingDown) return;
    isShuttingDown = true;
    stopHeartbeat();
    try {
      await fetch("/api/service/shutdown", { method: "POST" });
    } catch {}
    setStoppedUI("服务已停止");
  });

  // 叉掉网页或跳转前通知后端（跳转新页面/F5刷新或仍有其他标签页打开时，会通过 /status 或心跳取消 5 秒关机）
  window.addEventListener("beforeunload", () => {
    stopHeartbeat();
    if (isRunning && !isShuttingDown) {
      navigator.sendBeacon("/api/service/page_closed");
    }
  });

  // 页面加载时确认服务状态，并取消上一页跳转时触发的 5 秒关闭倒计时
  fetch("/api/service/status")
    .then(res => {
      if (!res.ok) throw new Error();
      startHeartbeat();
    })
    .catch(() => setStoppedUI("服务未运行"));
})();
