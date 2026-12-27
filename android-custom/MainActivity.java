package com.bagomarket.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private final CaptureGate<PermissionRequest> capture = new CaptureGate<>();
    private final ActivityResultLauncher<String> askForCapture = registerForActivityResult(
        new ActivityResultContracts.RequestPermission(), this::finishCapture);

    private static String permission(CaptureGate.Kind kind) {
        return kind == CaptureGate.Kind.CAMERA
            ? Manifest.permission.CAMERA : Manifest.permission.RECORD_AUDIO;
    }

    private boolean allowed(CaptureGate.Kind kind) {
        return checkSelfPermission(permission(kind)) == PackageManager.PERMISSION_GRANTED;
    }

    private String activePage() {
        if (isFinishing() || isDestroyed() || getBridge() == null
                || !getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.STARTED)) return null;
        return getBridge().getWebView().getUrl();
    }

    private void finishCapture(boolean granted) {
        capture.finish(granted, activePage(), (request, kind) -> {
            if (kind == null || !allowed(kind)) {
                request.deny();
                return;
            }
            String resource = kind == CaptureGate.Kind.CAMERA
                ? PermissionRequest.RESOURCE_VIDEO_CAPTURE : PermissionRequest.RESOURCE_AUDIO_CAPTURE;
            request.grant(new String[]{resource});
        });
    }

    @Override
    public void onStop() {
        PermissionRequest pending = capture.cancelPending();
        if (pending != null) pending.deny();
        super.onStop();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Bridge bridge = getBridge();
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
                // Leave file selection and other WebChromeClient callbacks to Capacitor.
                webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
                    @Override
                    public void onPermissionRequest(PermissionRequest request) {
                        CaptureGate.Kind kind = capture.begin(request, request.getOrigin().toString(),
                            activePage(), request.getResources());
                        if (kind == null) {
                            request.deny();
                            return;
                        }
                        if (allowed(kind)) {
                            finishCapture(true);
                            return;
                        }
                        try {
                            askForCapture.launch(permission(kind));
                        } catch (IllegalStateException | SecurityException unavailable) {
                            finishCapture(false);
                        }
                    }

                    @Override
                    public void onPermissionRequestCanceled(PermissionRequest request) {
                        capture.cancel(request);
                        super.onPermissionRequestCanceled(request);
                    }
                });
            }
        }
    }
}
