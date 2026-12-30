fractals.desync.us air-gapped launch notes
=========================================

1. Verify the archive before unzipping (run in the folder that holds
   offline-bundle.zip and SHA256SUMS.txt):

     sha256sum -c SHA256SUMS.txt

   Expected output: offline-bundle.zip: OK

2. Unzip and serve. Either launcher works:

     unzip offline-bundle.zip -d fractals-offline
     cd fractals-offline
     python3 -m http.server 8000 --bind 127.0.0.1

   or, for clean routes such as /learn/pqc and /research:

     python3 serve.py 8000

3. Open http://127.0.0.1:8000/ in a WebGL2 browser.

Note: python3 -m http.server serves files by their exact names, so use the
.html suffix for pages (for example /learn/pqc.html). serve.py also resolves
the clean routes used on the live site.

Do not open index.html as a file:// URL. Zero telemetry, no third-party requests.
