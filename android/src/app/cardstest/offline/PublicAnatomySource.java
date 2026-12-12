package app.cardstest.offline;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;

/** Fixed public source: no URL, headers, cookies or credentials supplied by the UI. */
final class PublicAnatomySource {
    static final String ROUTE = "/assets/public-anatomy-source.html";
    static final String REQUEST_HEADER = "X-TestBind-Public-Source";
    static final String REQUEST_VALUE = "anatomy-v1";
    static final String SOURCE = "https://classy-halva-b9ab1e.netlify.app/";
    static final int LIMIT = 2 * 1024 * 1024;

    static final class Response {
        final int status;
        final byte[] data;
        Response(int status, byte[] data) { this.status = status; this.data = data; }
    }

    private PublicAnatomySource() {}

    static Response fetch() throws IOException {
        HttpsURLConnection c = (HttpsURLConnection) new URL(SOURCE).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestMethod("GET");
            c.setConnectTimeout(7000);
            c.setReadTimeout(7000);
            c.setRequestProperty("Accept", "text/html, application/xhtml+xml");
            return readResponse(c);
        } finally {
            c.disconnect();
        }
    }

    static Response readResponse(HttpURLConnection c) throws IOException {
        int status = c.getResponseCode();
        if (status != 200) return new Response(status >= 400 && status <= 599 ? status : 502, null);
        String type = c.getContentType();
        if (type == null) return new Response(415, null);
        type = type.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (!type.equals("text/html") && !type.equals("application/xhtml+xml")) return new Response(415, null);
        if (c.getContentLengthLong() > LIMIT) return new Response(413, null);
        long deadline = System.nanoTime() + 10_000_000_000L;
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[16384];
            for (int n; (n = in.read(buffer)) != -1;) {
                if (System.nanoTime() > deadline) return new Response(504, null);
                if (out.size() + n > LIMIT) return new Response(413, null);
                out.write(buffer, 0, n);
            }
            return out.size() > 0 ? new Response(200, out.toByteArray()) : new Response(502, null);
        }
    }
}
