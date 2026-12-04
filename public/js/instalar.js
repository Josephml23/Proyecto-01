(function () {
  var origen = location.origin;
  document.getElementById('cmd-url').textContent = origen;

  document.getElementById('btn-copiar').addEventListener('click', function () {
    var texto = 'powershell -c "irm \'' + origen + '/instalar.ps1\' | iex"';
    navigator.clipboard.writeText(texto).then(function () {
      document.getElementById('ico-copiar').classList.add('hidden');
      document.getElementById('ico-ok').classList.remove('hidden');
      setTimeout(function () {
        document.getElementById('ico-copiar').classList.remove('hidden');
        document.getElementById('ico-ok').classList.add('hidden');
      }, 2000);
    });
  });
})();
