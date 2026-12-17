// 统一跳转封装。
//
// 为什么不能直接 wx.navigateTo：
//   分享到朋友圈后，别人点开的是「单页模式」(launch scene 1154)。
//   单页模式下路由类 API 全部不可用，直接 wx.navigateTo 会静默失败——
//   表现为「点了卡片没反应」，比不给入口还糟。
//   这里统一拦一道，提示用户走右上角「前往小程序」。
//
// 用法：const nav = require('../../utils/nav');
//       nav.go('/pages/market/market');

let singlePageCache = null;

/** 当前是否处于朋友圈单页模式（结果缓存，一次启动内不变） */
function isSinglePage() {
  if (singlePageCache !== null) return singlePageCache;
  try {
    const opt = typeof wx.getLaunchOptionsSync === 'function' ? wx.getLaunchOptionsSync() : null;
    singlePageCache = !!(opt && opt.scene === 1154);
  } catch (e) {
    singlePageCache = false;
  }
  return singlePageCache;
}

function go(url, opts) {
  if (isSinglePage()) {
    wx.showToast({
      title: '请点右上角「前往小程序」查看完整数据',
      icon: 'none',
      duration: 2000
    });
    return;
  }
  const fail = (opts && opts.fail) || function () {
    wx.reLaunch({ url: '/pages/market/market' });
  };
  wx.navigateTo({ url: url, fail: fail });
}

/**
 * 打开页面（历史名 switchTab，保留给下线页里的旧调用点，行为已改）。
 *
 * 2026-10-12：底部导航整体下线（原本只剩「二手房 / 方案」两栏，用户要求删掉「方案」项，
 * 而微信 tabBar 至少要 2 栏、配不了）—— 现在**一个 tab 页都没有**，
 * wx.switchTab 会直接失败，所以这里直通 navigateTo（走 nav.go 那套单页模式兜底）。
 */
function switchTab(url) {
  return go(url);
}

/** 返回上一页；没有上一页时退回 fallbackUrl（默认首页） */
function back(fallbackUrl) {
  if (isSinglePage()) {
    wx.showToast({
      title: '请点右上角「前往小程序」查看完整数据',
      icon: 'none',
      duration: 2000
    });
    return;
  }
  wx.navigateBack({
    fail: () => wx.reLaunch({ url: fallbackUrl || '/pages/market/market' })
  });
}

module.exports = { go, back, switchTab, isSinglePage };
