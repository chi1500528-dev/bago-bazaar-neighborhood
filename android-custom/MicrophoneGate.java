package com.bagomarket.app;

import java.net.URI;

/** One WebView recording request per Android permission result. */
final class MicrophoneGate<T> {
    private T pending;
    private boolean awaitingResult;

    static boolean trusted(String url) {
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

    boolean begin(T request, String origin, String page, int resourceCount) {
        if (awaitingResult || resourceCount != 1 || !trusted(origin) || !trusted(page)) return false;
        pending = request;
        awaitingResult = true;
        return true;
    }

    void cancel(T request) {
        if (request == pending) cancelPending();
    }

    T cancelPending() {
        // A late result must never be delivered to a different WebView request.
        T previous = pending;
        pending = null;
        return previous;
    }

    T finish() {
        awaitingResult = false;
        return cancelPending();
    }
}
