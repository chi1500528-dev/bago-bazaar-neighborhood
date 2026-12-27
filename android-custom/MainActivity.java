package com.bagomarket.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.Arrays;

public class MainActivity extends BridgeActivity {
    private final MicrophoneGate<PermissionRequest> microphone = new MicrophoneGate<>();
    private final ActivityResultLauncher<String> askForAudio = registerForActivityResult(
        new ActivityResultContracts.RequestPermission(), this::finishAudioRequest);

    private boolean canRecord() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private void finishAudioRequest(boolean allowed) {
        PermissionRequest request = microphone.finish();
        if (request == null) return; // WebView withdrew the request while Android was asking.
        if (allowed && canRecord() && !isFinishing() && !isDestroyed()
                && MicrophoneGate.trusted(getBridge().getWebView().getUrl())) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            request.deny();
        }
    }

    @Override
    public void onStop() {
        PermissionRequest pending = microphone.cancelPending();
        if (pending != null) pending.deny();
        super.onStop();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // BridgeActivity creates the bridge during super.onCreate().
        // Do not alter parent views or intercept scrolling/touch events.
        Bridge bridge = getBridge();
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
                // Keep Capacitor's picker, scanner and other WebChromeClient callbacks.
                webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
                    @Override
                    public void onPermissionRequest(PermissionRequest request) {
                        String[] resources = request.getResources();
                        if (!Arrays.asList(resources).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                            super.onPermissionRequest(request);
                            return;
                        }
                        if (isFinishing() || isDestroyed() || !microphone.begin(request,
                                request.getOrigin().toString(), webView.getUrl(), resources.length)) {
                            request.deny();
                            return;
                        }
                        if (canRecord()) {
                            finishAudioRequest(true);
                            return;
                        }
                        try {
                            askForAudio.launch(Manifest.permission.RECORD_AUDIO);
                        } catch (IllegalStateException | SecurityException unavailable) {
                            finishAudioRequest(false);
                        }
                    }

                    @Override
                    public void onPermissionRequestCanceled(PermissionRequest request) {
                        microphone.cancel(request);
                        super.onPermissionRequestCanceled(request);
                    }
                });
            }
        }
    }
}
