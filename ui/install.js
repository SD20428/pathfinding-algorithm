// 앱 설치 버튼과, 인터넷이 없어도 열리게 하는 서비스 워커(sw.js) 등록

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  const button = document.getElementById('install');
  button.classList.remove('hidden');
  button.onclick = () => {
    button.classList.add('hidden');
    event.prompt();
  };
});

navigator.serviceWorker?.register('sw.js').catch(console.error);
