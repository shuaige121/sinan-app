/* 返回键：先关弹层，再回上一个分页，最后才离开网站。
   切页和打开弹层各记一条历史；自己点 ✕ 关掉弹层时把那条收回，不留空按。 */
(function () {
  'use strict';
  if (!window.history || !history.pushState) return;
  var $ = function (id) { return document.getElementById(id); };
  var SHEETS = ['.cite-backdrop.shown', '#askdir-sheet.shown', '#qa-sheet.shown', '#share-sheet.shown', '#ics-sheet.shown', '#pcal-sheet.shown', '#bzq-overlay:not([hidden])'];
  var CLOSERS = { 'qa-sheet': 'qa-close', 'share-sheet': 'share-close', 'ics-sheet': 'ics-close', 'pcal-sheet': 'pcal-close', 'askdir-sheet': 'askdir-close' };
  function openSheet() { return document.querySelector(SHEETS.join(',')); }
  function activeTab() { var p = document.querySelector('.page.active'); return p ? p.id.replace(/^page-/, '') : 'today'; }
  function closeSheet(el) {
    var btn = $(CLOSERS[el.id]) || el.querySelector('.cite-close, [id$="-close"], #bzq-dismiss');
    if (btn) btn.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }
  history.replaceState({ tab: activeTab() }, '');
  var ignorePop = false, applying = false, queued = false;

  function sync() {
    queued = false;
    if (applying) return;
    var st = history.state || {}, tab = activeTab(), sheet = !!openSheet();
    if (st.sheet && !sheet) {
      // 弹层已经关掉。若同时切了页（点「入阁阅读」），这条就改记成新页，否则收回。
      if (st.tab !== tab) { history.replaceState({ tab: tab }, ''); return; }
      ignorePop = true; history.back(); return;
    }
    if (st.tab !== tab) { history.pushState({ tab: tab }, ''); st = { tab: tab }; }
    if (sheet && !st.sheet) history.pushState({ tab: tab, sheet: 1 }, '');
  }
  // 弹层的收起有动画，开合之间也可能连着发生，合并到下一拍再判断
  function queue() { if (!queued) { queued = true; setTimeout(sync, 30); } }

  window.addEventListener('popstate', function (e) {
    if (ignorePop) { ignorePop = false; return; }
    applying = true;
    var el = openSheet(), tab = (e.state && e.state.tab) || 'today';
    if (el) closeSheet(el);
    if (tab !== activeTab()) { var b = document.querySelector('.tabbar button[data-tab="' + tab + '"]'); if (b) b.click(); }
    setTimeout(function () { applying = false; }, 60);
  });
  new MutationObserver(queue).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
})();
