package com.bagomarket.app;

import java.net.URI;
import java.util.function.BiConsumer;

/** One capture resource and one WebView request per Android permission result. */
final class CaptureGate<T> {
    enum Kind { CAMERA, MICROPHONE }
    private T pending;
    private Kind awaiting;

    private static boolean trusted(String url) {
        if (url == null) return false;
        try {
            URI uri = URI.create(url);
            String authority = uri.getRawAuthority();
            return "https".equalsIgnoreCase(uri.getScheme())
                && ("bagomarket.shop".equalsIgnoreCase(authority)
                    || "bagomarket.shop:443".equalsIgnoreCase(authority));
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    Kind begin(T request, String origin, String page, String[] resources) {
        if (awaiting != null || request == null || resources == null || resources.length != 1
                || !trusted(origin) || !trusted(page)) return null;
        if ("android.webkit.resource.VIDEO_CAPTURE".equals(resources[0])) awaiting = Kind.CAMERA;
        else if ("android.webkit.resource.AUDIO_CAPTURE".equals(resources[0])) awaiting = Kind.MICROPHONE;
        else return null;
        pending = request;
        return awaiting;
    }

    void cancel(T request) {
        if (request == pending) cancelPending();
    }

    T cancelPending() {
        // Keep the slot reserved until Android returns the outstanding result.
        T previous = pending;
        pending = null;
        return previous;
    }

    void finish(boolean granted, String page, BiConsumer<T, Kind> answer) {
        T request = cancelPending();
        Kind kind = awaiting;
        awaiting = null;
        if (request != null) answer.accept(request, granted && trusted(page) ? kind : null);
    }
}
