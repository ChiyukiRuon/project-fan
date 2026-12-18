package top.chiyukiruon.fan

import android.view.MotionEvent
import android.widget.FrameLayout
import com.amap.api.maps.AMap
import com.amap.api.maps.CameraUpdateFactory
import com.amap.api.maps.MapsInitializer
import com.amap.api.maps.TextureMapView
import com.amap.api.maps.model.BitmapDescriptorFactory
import com.amap.api.maps.model.CameraPosition
import com.amap.api.maps.model.LatLng
import com.amap.api.maps.model.MarkerOptions
import com.amap.api.maps.model.PolylineOptions
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.RCTEventEmitter

class FanMapManager : SimpleViewManager<FanMapView>() {
  override fun getName() = "FanMap"

  override fun createViewInstance(context: ThemedReactContext) = FanMapView(context)

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
      mutableMapOf("topMapEvent" to mapOf("registrationName" to "onMapEvent"))

  @ReactProp(name = "scene")
  fun setScene(view: FanMapView, scene: ReadableMap?) {
    if (scene != null) view.display(scene)
  }

  override fun onDropViewInstance(view: FanMapView) {
    view.onHostDestroy()
    super.onDropViewInstance(view)
  }
}

class FanMapView(private val react: ThemedReactContext) : FrameLayout(react), LifecycleEventListener {
  private var texture: TextureMapView? = null

  init {
    // 用户确认当前版本的隐私政策后，才会挂载地图视图。
    MapsInitializer.updatePrivacyShow(react, true, true)
    MapsInitializer.updatePrivacyAgree(react, true)
    val view = TextureMapView(react)
    texture = view
    addView(view, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    view.onCreate(null)
    react.addLifecycleEventListener(this)
    val map = view.map
    map.setOnMapLoadedListener { emit("ready") }
    map.setOnMapClickListener { emit("pick", it) }
    map.setOnMarkerClickListener {
      emit("select", it.position, it.title.toInt())
      true
    }
    map.setOnCameraChangeListener(object : AMap.OnCameraChangeListener {
      override fun onCameraChange(position: CameraPosition) {}
      override fun onCameraChangeFinish(position: CameraPosition) = emit("move", position.target)
    })
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    parent?.requestDisallowInterceptTouchEvent(event.actionMasked != MotionEvent.ACTION_UP &&
        event.actionMasked != MotionEvent.ACTION_CANCEL)
    return super.dispatchTouchEvent(event)
  }

  private fun emit(kind: String, point: LatLng? = null, index: Int = -1) {
    if (id == NO_ID || texture == null) return
    val payload = Arguments.createMap().apply {
      putString("kind", kind)
      putInt("index", index)
      if (point != null) {
        putDouble("longitude", point.longitude)
        putDouble("latitude", point.latitude)
      }
    }
    react.getJSModule(RCTEventEmitter::class.java).receiveEvent(id, "topMapEvent", payload)
  }

  private fun point(row: ReadableMap) = LatLng(row.getDouble("latitude"), row.getDouble("longitude"))

  fun display(scene: ReadableMap) {
    val map = texture?.map ?: return
    map.clear()
    val lines = scene.getArray("lines")
    if (lines != null) {
      for (i in 0 until lines.size()) {
        val line = lines.getMap(i) ?: continue
        val points = line.getArray("points") ?: continue
        val active = line.getBoolean("active")
        val options = PolylineOptions()
            .color(if (active) 0xff24744e.toInt() else 0xaa66746b.toInt())
            .width(resources.displayMetrics.density * (if (active) 6f else 4f))
            .zIndex(if (active) 1f else 0f)
        for (j in 0 until points.size() - 1 step 2) {
          options.add(LatLng(points.getDouble(j + 1), points.getDouble(j)))
        }
        map.addPolyline(options)
      }
    }
    val pins = scene.getArray("pins") ?: return
    for (i in 0 until pins.size()) {
      val row = pins.getMap(i) ?: continue
      val hue = if (row.getBoolean("active")) BitmapDescriptorFactory.HUE_GREEN else BitmapDescriptorFactory.HUE_RED
      map.addMarker(MarkerOptions().position(point(row)).title(row.getInt("index").toString())
          .icon(BitmapDescriptorFactory.defaultMarker(hue)))
    }
    map.moveCamera(CameraUpdateFactory.newLatLngZoom(point(scene), scene.getDouble("zoom").toFloat()))
  }

  override fun onHostPause() { texture?.onPause() }
  override fun onHostResume() { texture?.onResume() }
  override fun onHostDestroy() {
    react.removeLifecycleEventListener(this)
    texture?.onDestroy()
    texture = null
  }
}
