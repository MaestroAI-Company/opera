package __PACKAGE_NAME__;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.WindowManager;
import com.facebook.react.ReactActivity;
import com.facebook.react.ReactActivityDelegate;
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint;
import com.facebook.react.defaults.DefaultReactActivityDelegate;
import com.facebook.react.modules.core.PermissionListener;
import expo.modules.ReactActivityDelegateWrapper;
public class OverlayActivity extends ReactActivity {

    private static OverlayActivity sInstance;
    //visible overlay ignores new invocations
    private static volatile boolean sShown;

    public static boolean isShown() {
        return sShown;
    }

    private static final String PREFS = "maestro_overlay";
    private static final String KEY_ONBOARDED = "onboarded";

    //js mirrors it for native
    public static void setOnboarded(Context context, boolean done) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ONBOARDED, done).apply();
    }

    //unknown defaults to done
    public static boolean needsOnboarding(Context context) {
        return !context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ONBOARDED, true);
    }

    //sleep ends the overlay session
    private final BroadcastReceiver screenOffReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    //close overlay only
    public static void finishOverlay() {
        final OverlayActivity activity = sInstance;
        if (activity == null) return;
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (sInstance != null) sInstance.finish();
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(null);
        //allow voice assistant overlay to wake and appear over keyguard
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        //keep screen awake while visible
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        sInstance = this;
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenOffReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenOffReceiver, filter);
        }
    }

    //own launches are not a leave
    private long launchedAt;

    @Override
    @SuppressWarnings("deprecation")
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        launchedAt = SystemClock.uptimeMillis();
        super.startActivityForResult(intent, requestCode, options);
    }

    //permission dialog dont leave
    @Override
    public void requestPermissions(String[] permissions, int requestCode, PermissionListener listener) {
        launchedAt = SystemClock.uptimeMillis();
        super.requestPermissions(permissions, requestCode, listener);
    }

    //emit overlay leave event
    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (SystemClock.uptimeMillis() - launchedAt > 1000) ScreenCaptureModule.emitOverlayLeaving();
    }

    @Override
    protected void onStart() {
        super.onStart();
        sShown = true;
    }

    @Override
    protected void onStop() {
        sShown = false;
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(screenOffReceiver);
        TextSelectionLayer.INSTANCE.hide();
        //release fullscreen capture bitmap on close
        ScreenshotHolder.clear();
        if (sInstance == this) sInstance = null;
        super.onDestroy();
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        //restart js on activity reuse
        ScreenCaptureModule.emitOverlayReopened();
    }

    @Override
    protected String getMainComponentName() { return "AssistantOverlay"; }

    @Override
    protected ReactActivityDelegate createReactActivityDelegate() {
        return new ReactActivityDelegateWrapper(
            this,
            BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
            new DefaultReactActivityDelegate(
                this,
                getMainComponentName(),
                DefaultNewArchitectureEntryPoint.getFabricEnabled()
            )
        );
    }
}
