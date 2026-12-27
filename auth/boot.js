// 入口(gate.js)が動かないときに、真っ白のままにせず理由を出す。gate.js と違い、file:// でも動く普通のスクリプト。
(function () {
  function tell(text) {
    var box = document.createElement('div');
    box.id = 'authGate';
    box.textContent = text;
    document.documentElement.appendChild(box);
  }
  if (location.protocol === 'file:') {
    tell('このファイルを直接開いても使えません。公開している URL から開いてください。');
    return;
  }
  setTimeout(function () {
    if (!window.__authGateStarted) tell('ログインの部品を読み込めませんでした。電波のある場所で、開き直してください。');
  }, 12000);
})();
