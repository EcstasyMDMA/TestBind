package app.cardstest.offline;

import android.app.Activity;

/** Optional implementation is packaged only by the AndroidX-enabled build. */
interface GoogleAccountEntry {
    /** App presentation only. All credentials and profile storage remain native. */
    interface Display {
        void presentGoogleAccount(String state, String name, String account, String error, Runnable accept);
    }
    interface DriveCallback { void finish(String accessToken, String error); }
    default void authorizeDrive(boolean allowPrompt, DriveCallback callback){callback.finish(null,"Google Drive не подключён.");}
    default boolean onDriveActivityResult(int code, int result, android.content.Intent data){return false;}
    boolean enabled();
    void show();
    void close();

    static GoogleAccountEntry load(Activity activity) {
        try {
            Class<?> provider = Class.forName("app.cardstest.offline.NativeGoogleAccount");
            return (GoogleAccountEntry) provider.getDeclaredConstructor(Activity.class).newInstance(activity);
        } catch (ReflectiveOperationException | LinkageError | SecurityException ignored) {
            return null;
        }
    }
}
