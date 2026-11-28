package com.fusheng.yiji;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import java.util.ArrayList;
import java.util.List;

/**
 * 单次定位。优先取系统最近一次已知位置（毫秒级返回，保证界面不卡），
 * 同时监听各 provider 拿更准的点；20 秒后无论如何都给一个结果。
 */
public class LocationHelper {

    public interface Callback {
        void onSuccess(double lat, double lng, float accuracy, String provider, boolean cached);

        void onError(String reason);
    }

    private static final long TIMEOUT_MS = 20000L;
    private static final float GOOD_ACCURACY = 60f;

    private final Context ctx;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private LocationManager lm;
    private Callback cb;
    private boolean done;
    private Location best;
    private Location fallback;
    private final List<String> listening = new ArrayList<>();

    public LocationHelper(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public void request(Callback callback) {
        this.cb = callback;
        this.done = false;

        if (!granted()) {
            finishError("no-permission");
            return;
        }

        try {
            lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        } catch (Throwable t) {
            lm = null;
        }
        if (lm == null) {
            finishError("no-service");
            return;
        }

        boolean any = false;
        for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (!lm.isProviderEnabled(p)) continue;
                any = true;
                Location last = lm.getLastKnownLocation(p);
                if (last != null) {
                    if (fallback == null || last.getTime() > fallback.getTime()) fallback = last;
                }
            } catch (Throwable ignored) {
            }
        }
        if (!any) {
            finishError("location-disabled");
            return;
        }

        // 已知位置足够新就直接返回，体验最快
        if (fallback != null && System.currentTimeMillis() - fallback.getTime() < 120000L) {
            finishSuccess(fallback, true);
            return;
        }

        startListeners();

        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                onTimeout();
            }
        }, TIMEOUT_MS);
    }

    private boolean granted() {
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void startListeners() {
        for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (!lm.isProviderEnabled(p)) continue;
                lm.requestLocationUpdates(p, 1000L, 0f, listener, Looper.getMainLooper());
                listening.add(p);
            } catch (Throwable ignored) {
            }
        }
    }

    private final LocationListener listener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            if (location == null || done) return;
            if (best == null || location.getAccuracy() < best.getAccuracy()) {
                best = location;
            }
            if (location.getAccuracy() > 0 && location.getAccuracy() <= GOOD_ACCURACY) {
                finishSuccess(location, false);
            }
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) {
        }

        @Override
        public void onProviderEnabled(String provider) {
        }

        @Override
        public void onProviderDisabled(String provider) {
        }
    };

    private void onTimeout() {
        if (done) return;
        if (best != null) {
            finishSuccess(best, false);
        } else if (fallback != null) {
            finishSuccess(fallback, true);
        } else {
            finishError("timeout");
        }
    }

    private void finishSuccess(Location l, boolean cached) {
        if (done) return;
        done = true;
        stop();
        if (cb != null) {
            cb.onSuccess(l.getLatitude(), l.getLongitude(), l.getAccuracy(),
                    String.valueOf(l.getProvider()), cached);
        }
    }

    private void finishError(String reason) {
        if (done) return;
        done = true;
        stop();
        if (cb != null) cb.onError(reason);
    }

    private void stop() {
        handler.removeCallbacksAndMessages(null);
        if (lm != null) {
            try {
                lm.removeUpdates(listener);
            } catch (Throwable ignored) {
            }
        }
        listening.clear();
    }
}
