package com.example.musicflow_app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import com.ryanheise.audioservice.AudioServiceActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : AudioServiceActivity() {
    private val usbFilter = IntentFilter("android.hardware.usb.action.USB_STATE")
    private var usbChannel: MethodChannel? = null
    private var watching = false
    private val usbReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.hasExtra("connected")) {
                usbChannel?.invokeMethod("changed", intent.getBooleanExtra("connected", false))
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        usbChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "musicflow/usb")
        usbChannel?.setMethodCallHandler { call, result ->
            if (call.method != "watch") {
                result.notImplemented()
                return@setMethodCallHandler
            }
            val receiver = if (watching) null else usbReceiver
            val state = if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(receiver, usbFilter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(receiver, usbFilter)
            }
            watching = true
            result.success(state?.extras?.getBoolean("connected"))
        }
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        if (watching) unregisterReceiver(usbReceiver)
        watching = false
        usbChannel?.setMethodCallHandler(null)
        usbChannel = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}
