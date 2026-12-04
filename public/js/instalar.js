(function () {
  var comando = "powershell -c \"irm 'https://raw.githubusercontent.com/Josephml23/Proyecto-01/main/instalar-remoto.ps1' | iex\"";

  document.getElementById('btn-copiar').addEventListener('click', function () {
    navigator.clipboard.writeText(comando).then(function () {
      document.getElementById('ico-copiar').classList.add('hidden');
      document.getElementById('ico-ok').classList.remove('hidden');
      setTimeout(function () {
        document.getElementById('ico-copiar').classList.remove('hidden');
        document.getElementById('ico-ok').classList.add('hidden');
      }, 2000);
    });
  });
})();
