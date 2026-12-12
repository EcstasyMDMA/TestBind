package app.cardstest.offline;

/** Let WebView handle CORS only for the Drive routes used by the sync transport. */
final class DriveRequests {
    private static final String FILES = "/drive/v3/files";
    private static final String UPLOAD = "/upload/drive/v3/files";
    private DriveRequests() {}
    private static boolean file(String path, String collection) {
        return path.startsWith(collection + "/")
                && path.substring(collection.length() + 1).matches("[A-Za-z0-9_-]{1,160}");
    }
    static boolean permits(String authority, String path, String method) {
        if (!"www.googleapis.com".equals(authority) || path == null) return false;
        if ("OPTIONS".equals(method)) {
            return path.equals(FILES) || file(path, FILES) || path.equals(UPLOAD) || file(path, UPLOAD);
        }
        return "POST".equals(method) && path.equals(UPLOAD)
                || "PATCH".equals(method) && file(path, UPLOAD);
    }
}
