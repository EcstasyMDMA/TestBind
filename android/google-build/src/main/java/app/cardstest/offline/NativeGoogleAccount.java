package app.cardstest.offline;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.CancellationSignal;
import android.widget.Toast;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.NoCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/** A native device-account choice, not proof of identity to a backend or Drive authorization. */
public final class NativeGoogleAccount implements GoogleAccountEntry {
    private static final String PROFILE_STORE = "testbind-google-profile";
    private static final String ACCOUNT = "account";
    private static final String NAME = "name";
    private static final String DRIVE_READY = "drive-authorized-for";
    private final Activity activity;
    private final CredentialManager credentials;
    private final SharedPreferences profile;
    private final String webClientId;
    private CancellationSignal pending;
    private final GoogleAccountEntry.Display display;
    private boolean closed;

    public NativeGoogleAccount(Activity activity) {
        this.activity = activity;
        this.display = (GoogleAccountEntry.Display) activity;
        this.credentials = CredentialManager.create(activity);
        this.profile = activity.getSharedPreferences(PROFILE_STORE, Context.MODE_PRIVATE);
        this.webClientId = activity.getString(R.string.testbind_google_web_client_id);
    }

    @Override public boolean enabled() {
        return webClientId.matches("[0-9]+-[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com");
    }

    @Override public void show() {
        if (!alive() || !enabled() || pending != null) return;
        final String account = profile.getString(ACCOUNT, "");
        if (account.isEmpty()) {
            display.presentGoogleAccount("signed-out", "", "", "", this::signIn);
        } else {
            display.presentGoogleAccount("signed-in", profile.getString(NAME, ""), account, "", this::signOut);
        }
    }

    private static final int DRIVE_REQUEST = 224;
    private static final String DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private DriveCallback driveCallback;
    private String driveAccount;
    private boolean driveInteractive;

    @Override public void authorizeDrive(boolean allowPrompt, DriveCallback cb) {
        if (!alive() || !enabled() || driveCallback != null) {
            cb.finish(null,"Разрешение Google Drive сейчас недоступно.");return;
        }
        String account=profile.getString(ACCOUNT,"");
        if(account.isEmpty()){cb.finish(null,"Сначала войди в аккаунт Google в TestBind.");return;}
        if(!allowPrompt && !account.equals(profile.getString(DRIVE_READY,""))){
            cb.finish(null,"Для автосинхронизации сначала синхронизируй вручную.");return;
        }
        driveCallback=cb;
        driveAccount=account;
        driveInteractive=allowPrompt;
        com.google.android.gms.auth.api.identity.AuthorizationRequest request =
            new com.google.android.gms.auth.api.identity.AuthorizationRequest.Builder()
                .setAccount(new android.accounts.Account(account,"com.google"))
                .setRequestedScopes(java.util.Collections.singletonList(new com.google.android.gms.common.api.Scope(DRIVE_SCOPE)))
                .build();
        com.google.android.gms.auth.api.identity.Identity.getAuthorizationClient(activity).authorize(request)
            .addOnSuccessListener(activity,result->{
                if(!alive()||driveCallback!=cb)return;
                if(!result.hasResolution()){deliverDrive(result);return;}
                if(!allowPrompt){
                    finishDrive(null,"Google просит заново подтвердить доступ. Синхронизируй вручную.");return;
                }
                try {
                    activity.startIntentSenderForResult(result.getPendingIntent().getIntentSender(),DRIVE_REQUEST,null,0,0,0);
                } catch (android.content.IntentSender.SendIntentException | RuntimeException e) {
                    finishDrive(null,"Не удалось открыть разрешения Google Drive.");
                }
            })
            .addOnFailureListener(activity,e->{if(driveCallback==cb)finishDrive(null,"Google не дал разрешение на папку TestBind.");});
    }
    private void deliverDrive(com.google.android.gms.auth.api.identity.AuthorizationResult result){
        if(driveAccount==null || !driveAccount.equals(profile.getString(ACCOUNT,""))){
            finishDrive(null,"Аккаунт Google изменился. Синхронизируй вручную.");return;
        }
        String token=result.getAccessToken();
        if(token==null || token.isEmpty() || result.getGrantedScopes()==null || !result.getGrantedScopes().contains(DRIVE_SCOPE)){
            finishDrive(null,"Google не выдал доступ к папке TestBind.");return;
        }
        if(driveInteractive)profile.edit().putString(DRIVE_READY,driveAccount).apply();
        finishDrive(token,"");
    }
    private void finishDrive(String token,String error){
        DriveCallback cb=driveCallback;driveCallback=null;driveAccount=null;driveInteractive=false;
        if(cb!=null&&alive())cb.finish(token,error);
    }
    @Override public boolean onDriveActivityResult(int code,int result,android.content.Intent data){
        if(code!=DRIVE_REQUEST)return false;
        if(driveCallback==null)return true;
        if(result!=Activity.RESULT_OK||data==null){finishDrive(null,"Доступ Google Drive не выдан.");return true;}
        try{deliverDrive(com.google.android.gms.auth.api.identity.Identity.getAuthorizationClient(activity)
            .getAuthorizationResultFromIntent(data));}
        catch(com.google.android.gms.common.api.ApiException e){finishDrive(null,"Google не подтвердил разрешение.");}
        return true;
    }

    private boolean alive() { return !closed && !activity.isFinishing() && !activity.isDestroyed(); }

    private static String displayValue(String value, int max) {
        if (value == null) return "";
        String result = value.replaceAll("[\\p{Cc}\\p{Cf}]", " ").trim();
        return result.substring(0, Math.min(result.length(), max));
    }

    private void signIn() {
        if (!alive() || pending != null) return;
        final CancellationSignal requestSignal = new CancellationSignal();
        pending = requestSignal;
        try {
            GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(webClientId).build();
            GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
            credentials.getCredentialAsync(activity, request, requestSignal, activity.getMainExecutor(),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            if (!finish(requestSignal)) return;
                            Credential value = response.getCredential();
                            if (!(value instanceof CustomCredential) ||
                                    !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(value.getType())) {
                                showFailure("Google не вернул данные выбранного аккаунта.");
                                return;
                            }
                            try {
                                GoogleIdTokenCredential selected = GoogleIdTokenCredential.createFrom(value.getData());
                                String email = displayValue(selected.getEmail(), 240);
                                String name = displayValue(selected.getDisplayName(), 100);
                                String label = email.isEmpty() ? (name.isEmpty() ? "Аккаунт выбран" : name) : email;
                                // Deliberately do not read or persist the ID token, or call any other API.
                                if (!profile.edit().remove(DRIVE_READY).putString(ACCOUNT, label).putString(NAME, name).commit()) {
                                    profile.edit().clear().apply();
                                    showFailure("Не удалось сохранить выбранный профиль.");
                                    return;
                                }
                                activity.getWindow().getDecorView().post(() -> show());
                            } catch (Exception malformed) {
                                showFailure("Не удалось прочитать профиль выбранного аккаунта Google.");
                            }
                        }
                        @Override public void onError(GetCredentialException error) {
                            if (!finish(requestSignal) || error instanceof GetCredentialCancellationException) return;
                            if (error instanceof NoCredentialException || error instanceof GetCredentialProviderConfigurationException) {
                                showFailure("Google не предложил аккаунт. Проверь аккаунт в Android, сервисы Google Play и конфигурацию сборки.");
                                return;
                            }
                            showFailure("Не удалось войти через Google. Проверь подключение, конфигурацию OAuth и сервисы Google Play.");
                        }
                    });
        } catch (RuntimeException failure) {
            if (finish(requestSignal)) showFailure("Не удалось открыть системное окно входа Google.");
        }
    }

    private void signOut() {
        if (!alive() || pending != null) return;
        if (!profile.edit().clear().commit()) {
            showFailure("Не удалось удалить локальный профиль. Попробуй ещё раз.");
            return;
        }
        final CancellationSignal requestSignal = new CancellationSignal();
        pending = requestSignal;
        try {
            credentials.clearCredentialStateAsync(new ClearCredentialStateRequest(), requestSignal, activity.getMainExecutor(),
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override public void onResult(Void unused) {
                            if (finish(requestSignal)) toast("Ты вышел из аккаунта в TestBind.");
                        }
                        @Override public void onError(ClearCredentialException error) {
                            if (finish(requestSignal)) toast("Профиль удалён из TestBind; системный сеанс Google не обновился.");
                        }
                    });
        } catch (RuntimeException failure) {
            if (finish(requestSignal)) toast("Профиль удалён из TestBind; системный сеанс Google не обновился.");
        }
    }

    private boolean finish(CancellationSignal signal) {
        if (pending != signal) return false;
        pending = null;
        return alive();
    }
    private void toast(String text) { if (alive()) Toast.makeText(activity, text, Toast.LENGTH_LONG).show(); }
    private void showFailure(String message) {
        if (!alive()) return;
        display.presentGoogleAccount("error", "", "", message, null);
    }

    @Override public void close() {
        closed = true;
        driveCallback = null;
        driveAccount = null;
        driveInteractive = false;
        if (pending != null) { pending.cancel(); pending = null; }
    }
}
