package app.namu.tts

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.Debug
import android.util.Log
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

class ModelFileMissing(name: String) : CodedException("E_MISSING_FILE", "Model file is missing: $name", null)
class ModelNotLoaded : CodedException("E_NOT_LOADED", "No model is loaded", null)
class ModelLoadFailed(cause: Throwable) : CodedException("E_LOAD_FAILED", "Model could not be loaded: ${cause.message}", cause)
class OutOfMemory(cause: Throwable) : CodedException("E_OUT_OF_MEMORY", "Not enough memory: ${cause.message}", cause)
class SynthFailed(cause: Throwable) : CodedException("E_SYNTH_FAILED", "Synthesis failed: ${cause.message}", cause)

/**
 * Local Korean speech for Namu: Supertonic 3 on ONNX Runtime. Text never leaves the device;
 * the network is only used to download the voice pack the user asked for.
 * Only one engine exists at a time and every use of it is serialized.
 */
class NamuTtsModule : Module() {
  private val lock = Any()
  private var engine: SupertonicEngine? = null
  private var engineDir: File? = null
  private var engineFold = false
  private val styles = mutableMapOf<String, VoiceStyle>()
  private val player = Player()
  // Handwriting recognizer: loaded on first use, kept until the pack changes or the app ends.
  private val inkLock = Any()
  private var ink: InkRecognizer? = null
  private var inkDir: String? = null
  private var callbacks: ComponentCallbacks2? = null

  private fun path(p: String) = File(p.removePrefix("file://"))

  // The dictionary audio database stays open between calls: opening it for every
  // word cost time and, now and then, failed, which sent the word to the phone voice.
  private val dictLock = Any()
  private var dictDb: android.database.sqlite.SQLiteDatabase? = null
  private var dictPath: String? = null

  private fun closeDict() {
    runCatching { dictDb?.close() }
    dictDb = null
    dictPath = null
  }

  private fun openDict(db: String): android.database.sqlite.SQLiteDatabase? {
    val f = path(db)
    if (dictPath == f.absolutePath && dictDb?.isOpen == true) return dictDb
    closeDict()
    if (!f.isFile) return null
    val d = android.database.sqlite.SQLiteDatabase.openDatabase(
      f.absolutePath, null,
      android.database.sqlite.SQLiteDatabase.OPEN_READONLY or android.database.sqlite.SQLiteDatabase.NO_LOCALIZED_COLLATORS,
    )
    dictDb = d
    dictPath = f.absolutePath
    return d
  }

  /** Runs a query on the pack; one retry with a fresh connection if the first try fails. */
  private fun <T> withDict(db: String, block: (android.database.sqlite.SQLiteDatabase) -> T): T? = synchronized(dictLock) {
    try {
      openDict(db)?.let(block)
    } catch (e: Throwable) {
      Log.w("NamuTts", "dictionary audio: ${e.javaClass.simpleName}, retrying")
      closeDict()
      openDict(db)?.let(block)
    }
  }

  private fun dictHas(db: String, text: String): Boolean =
    withDict(db) { d -> d.rawQuery("SELECT 1 FROM audio WHERE text = ?", arrayOf(text)).use { it.moveToFirst() } } ?: false

  private fun dictBlob(db: String, text: String): ByteArray? =
    withDict(db) { d -> d.rawQuery("SELECT data FROM audio WHERE text = ?", arrayOf(text)).use { c -> if (c.moveToFirst()) c.getBlob(0) else null } }

  private fun context(): Context = appContext.reactContext ?: throw CodedException("E_CONTEXT", "Android context unavailable", null)

  private fun memory(): Map<String, Any?> {
    var rss = 0.0
    var peak = 0.0
    runCatching {
      File("/proc/self/status").forEachLine { line ->
        if (line.startsWith("VmRSS:")) rss = line.trim().split(Regex("\\s+"))[1].toDouble() / 1024
        if (line.startsWith("VmHWM:")) peak = line.trim().split(Regex("\\s+"))[1].toDouble() / 1024
      }
    }
    return mapOf("rssMb" to rss, "peakMb" to peak, "nativeHeapMb" to Debug.getNativeHeapAllocatedSize() / 1048576.0)
  }

  private fun prefs() = context().getSharedPreferences("namu_tts", Context.MODE_PRIVATE)
  private fun aacUsable(): Boolean = runCatching { !prefs().getBoolean("aac_broken", false) }.getOrDefault(false)
  private fun markAacBroken() {
    runCatching { prefs().edit().putBoolean("aac_broken", true).apply() }
  }

  private fun releaseEngine() {
    synchronized(lock) {
      engine?.close()
      engine = null
      engineDir = null
      styles.clear()
    }
  }

  override fun definition() = ModuleDefinition {
    Name("NamuTts")

    Events("onDownloadProgress", "onEngineReleased")

    OnCreate {
      // When Android runs low on memory the model (hundreds of MB) is the first thing to give back.
      val cb = object : ComponentCallbacks2 {
        override fun onTrimMemory(level: Int) {
          @Suppress("DEPRECATION")
          if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && engine != null) {
            Log.i(TTS_LOG_TAG, "Releasing engine on memory pressure, level $level")
            releaseEngine()
            sendEvent("onEngineReleased", mapOf("reason" to "memory", "level" to level))
          }
        }
        override fun onConfigurationChanged(newConfig: Configuration) {}
        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE)
      }
      appContext.reactContext?.applicationContext?.registerComponentCallbacks(cb)
      callbacks = cb
    }

    OnDestroy {
      callbacks?.let { appContext.reactContext?.applicationContext?.unregisterComponentCallbacks(it) }
      player.stop()
      releaseEngine()
      synchronized(dictLock) { closeDict() }
      synchronized(inkLock) { runCatching { ink?.close() }; ink = null; inkDir = null }
    }

    /** App-private storage that survives updates and is left out of Android cloud backup. */
    Function("storageDir") { context().noBackupFilesDir.absolutePath }

    AsyncFunction("deviceInfo") {
      val am = context().getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      val mi = ActivityManager.MemoryInfo().also { am?.getMemoryInfo(it) }
      mapOf(
        "sdk" to Build.VERSION.SDK_INT,
        "abis" to Build.SUPPORTED_ABIS.joinToString(),
        "cores" to Runtime.getRuntime().availableProcessors(),
        "totalRamMb" to mi.totalMem / 1048576.0,
        "availRamMb" to mi.availMem / 1048576.0,
        "lowRamDevice" to (am?.isLowRamDevice ?: false),
        "lowMemory" to mi.lowMemory,
      )
    }

    AsyncFunction("memory") { memory() }

    /** What the synthesis queue needs to decide whether to work now. */
    AsyncFunction("conditions") {
      val ctx = context()
      val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as? android.os.BatteryManager
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
      val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      val mi = ActivityManager.MemoryInfo().also { am?.getMemoryInfo(it) }
      mapOf(
        "battery" to (bm?.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1),
        "charging" to (bm?.isCharging ?: false),
        "powerSave" to (pm?.isPowerSaveMode ?: false),
        // 0 none … 3 severe, 4+ critical (Android 10+); -1 unknown.
        "thermal" to (if (Build.VERSION.SDK_INT >= 29) pm?.currentThermalStatus ?: -1 else -1),
        "availRamMb" to mi.availMem / 1048576.0,
        "lowMemory" to mi.lowMemory,
      )
    }

    AsyncFunction("freeSpaceMb") { dir: String ->
      val f = path(dir).let { if (it.exists()) it else it.parentFile ?: it }
      f.usableSpace / 1048576.0
    }

    AsyncFunction("sha256") { file: String ->
      val f = path(file)
      if (!f.exists()) throw ModelFileMissing(f.name)
      val md = MessageDigest.getInstance("SHA-256")
      f.inputStream().use { input ->
        val buf = ByteArray(1 shl 20)
        while (true) {
          val n = input.read(buf)
          if (n < 0) break
          md.update(buf, 0, n)
        }
      }
      md.digest().joinToString("") { "%02x".format(it) }
    }

    AsyncFunction("download") { url: String, dest: String, expectedSize: Double ->
      try {
        Downloader.download(url, path(dest), expectedSize.toLong()) { bytes, total ->
          sendEvent("onDownloadProgress", mapOf("dest" to dest, "bytes" to bytes.toDouble(), "total" to total.toDouble()))
        }.toDouble()
      } catch (e: Downloader.HttpError) {
        throw CodedException("E_HTTP_${e.status}", e.message, e)
      } catch (e: InterruptedException) {
        throw CodedException("E_CANCELLED", "Download cancelled", e)
      } catch (e: java.io.IOException) {
        throw CodedException("E_NETWORK", "Network error: ${e.message}", e)
      }
    }

    Function("cancelDownload") { Downloader.cancelled = true }

    // Small file helpers for the voice pack and cache folders (all inside storageDir).
    AsyncFunction("fileSize") { file: String -> path(file).let { if (it.isFile) it.length().toDouble() else -1.0 } }

    AsyncFunction("exists") { file: String -> path(file).exists() }

    AsyncFunction("readText") { file: String -> path(file).let { if (it.isFile) it.readText() else null } }

    /** Writes a small text file through a temporary file and a rename. */
    AsyncFunction("writeTextAtomic") { file: String, text: String ->
      val f = path(file)
      f.parentFile?.mkdirs()
      val tmp = File(f.parentFile, "${f.name}.part")
      java.io.FileOutputStream(tmp).use { out ->
        out.write(text.toByteArray())
        out.fd.sync()
      }
      if (!tmp.renameTo(f)) {
        tmp.delete()
        throw CodedException("E_IO", "Could not write ${f.name}", null)
      }
      true
    }

    /** Renames a folder in one step; fails if the target exists. */
    AsyncFunction("moveDir") { from: String, to: String ->
      val a = path(from)
      val b = path(to)
      if (b.exists()) throw CodedException("E_IO", "Target exists: ${b.name}", null)
      b.parentFile?.mkdirs()
      if (!a.renameTo(b)) throw CodedException("E_IO", "Could not move ${a.name}", null)
      true
    }

    /** Unpacks a .gz file through a temporary file and a rename; returns the unpacked size. */
    AsyncFunction("gunzip") { from: String, to: String ->
      val out = path(to)
      out.parentFile?.mkdirs()
      val tmp = File(out.parentFile, "${out.name}.part")
      java.util.zip.GZIPInputStream(path(from).inputStream().buffered(1 shl 16)).use { input ->
        java.io.FileOutputStream(tmp).use { o ->
          input.copyTo(o, 1 shl 16)
          o.fd.sync()
        }
      }
      if (!tmp.renameTo(out)) {
        tmp.delete()
        throw CodedException("E_IO", "Could not move ${out.name}", null)
      }
      out.length().toDouble()
    }

    /** Copies a file through a temporary file and a rename (reusing unchanged pack files on update). */
    AsyncFunction("copyFile") { from: String, to: String ->
      val a = path(from)
      val b = path(to)
      if (!a.isFile) throw ModelFileMissing(a.name)
      b.parentFile?.mkdirs()
      val tmp = File(b.parentFile, "${b.name}.part")
      a.inputStream().use { input -> java.io.FileOutputStream(tmp).use { o -> input.copyTo(o, 1 shl 20); o.fd.sync() } }
      if (!tmp.renameTo(b)) {
        tmp.delete()
        throw CodedException("E_IO", "Could not move ${b.name}", null)
      }
      b.length().toDouble()
    }

    /** Joins downloaded parts into one file (through a temporary file and a rename). */
    AsyncFunction("concatFiles") { parts: List<String>, to: String ->
      val b = path(to)
      b.parentFile?.mkdirs()
      val tmp = File(b.parentFile, "${b.name}.part")
      java.io.FileOutputStream(tmp).use { o ->
        for (p in parts) path(p).inputStream().use { it.copyTo(o, 1 shl 20) }
        o.fd.sync()
      }
      if (!tmp.renameTo(b)) {
        tmp.delete()
        throw CodedException("E_IO", "Could not move ${b.name}", null)
      }
      b.length().toDouble()
    }

    /**
     * Copies one recording out of the dictionary audio database (table audio(text, data)) into
     * `out`. Returns false when the text is not there. Read-only; the text is not logged.
     */
    AsyncFunction("dictAudio") { db: String, text: String, out: String ->
      val bytes = dictBlob(db, text) ?: return@AsyncFunction false
      val o = path(out)
      o.parentFile?.mkdirs()
      val tmp = File(o.parentFile, "${o.name}.part")
      tmp.writeBytes(bytes)
      if (!tmp.renameTo(o)) {
        tmp.delete()
        return@AsyncFunction false
      }
      true
    }

    /** Loads the handwriting model from a pack folder (rec.onnx + dict.txt); a no-op if already loaded. */
    AsyncFunction("inkLoad") { dir: String ->
      synchronized(inkLock) {
        val d = path(dir)
        if (ink != null && inkDir == d.absolutePath) return@AsyncFunction true
        runCatching { ink?.close() }
        ink = null
        inkDir = null
        if (!File(d, "rec.onnx").isFile || !File(d, "dict.txt").isFile) throw ModelFileMissing("rec.onnx")
        try {
          ink = InkRecognizer(d)
          inkDir = d.absolutePath
        } catch (e: OutOfMemoryError) {
          throw OutOfMemory(e)
        } catch (e: Throwable) {
          throw ModelLoadFailed(e)
        }
        true
      }
    }

    /** Recognizes strokes (each x0, y0, x1, y1, …). With `expected`, also scores that text. */
    AsyncFunction("inkRecognize") { strokes: List<List<Double>>, expected: String?, withImage: Boolean ->
      val r = synchronized(inkLock) { ink ?: throw ModelNotLoaded() }.recognize(strokes, expected, withImage)
      mapOf("text" to r.text, "score" to r.score, "ms" to r.ms.toDouble(), "image" to r.image)
    }

    AsyncFunction("inkRelease") {
      synchronized(inkLock) { runCatching { ink?.close() }; ink = null; inkDir = null }
    }

    View(InkView::class) {
      Events("onStrokesChanged")
      Prop("inkColor") { view: InkView, color: String? -> view.setInkColor(color) }
      AsyncFunction("clear") { view: InkView -> view.clear() }
      AsyncFunction("undo") { view: InkView -> view.undo() }
      AsyncFunction("strokes") { view: InkView -> view.snapshot() }
    }

    AsyncFunction("dictAudioHas") { db: String, text: String -> dictHas(db, text) }

    AsyncFunction("deleteTree") { file: String ->
      // The pack database may be open: close it before its file goes.
      synchronized(dictLock) {
        val f = path(file).absolutePath
        if (dictPath != null && (dictPath == f || dictPath!!.startsWith("$f/"))) closeDict()
      }
      path(file).deleteRecursively()
    }

    AsyncFunction("listDir") { dir: String -> path(dir).list()?.toList() ?: emptyList<String>() }

    AsyncFunction("dirSize") { dir: String -> path(dir).walkTopDown().filter { it.isFile }.sumOf { it.length() }.toDouble() }

    AsyncFunction("isLoaded") { dir: String, fold: Boolean ->
      synchronized(lock) { engine != null && engineDir == path(dir) && engineFold == fold }
    }

    AsyncFunction("load") { dir: String, threads: Int, fold: Boolean ->
      synchronized(lock) {
        if (engine != null && engineDir == path(dir) && engineFold == fold) {
          return@AsyncFunction mapOf("loadMs" to 0.0, "memory" to memory())
        }
        engine?.close(); engine = null; engineDir = null; styles.clear()
        System.gc()
        Log.i(TTS_LOG_TAG, "Loading model: threads=$threads, fold=$fold")
        val t0 = System.nanoTime()
        try {
          engine = SupertonicEngine(path(dir), threads, fold)
          engineDir = path(dir)
          engineFold = fold
        } catch (e: CodedException) {
          throw e
        } catch (e: OutOfMemoryError) {
          System.gc()
          throw OutOfMemory(e)
        } catch (e: Throwable) {
          throw ModelLoadFailed(e)
        }
        mapOf("loadMs" to (System.nanoTime() - t0) / 1e6, "memory" to memory())
      }
    }

    /**
     * Synthesizes text into `outBase` + ".m4a" (when `compress` and AAC works here) or ".wav",
     * written atomically; returns the format used. The text is not logged.
     */
    AsyncFunction("synthToFile") { text: String, voice: String, steps: Int, speed: Double, seed: Double, outBase: String, compress: Boolean ->
      val audio: FloatArray
      val rate: Int
      val totalMs: Double
      synchronized(lock) {
        val e = engine ?: throw ModelNotLoaded()
        val dir = engineDir ?: throw ModelNotLoaded()
        if (!Regex("^[A-Za-z0-9_-]{1,32}$").matches(voice)) throw ModelFileMissing("voice_styles/$voice.json")
        try {
          val style = styles.getOrPut(voice) { e.loadStyle(File(dir, "voice_styles/$voice.json")) }
          val r = e.synth(text, style, steps, speed, seed.toLong())
          audio = Loudness.normalize(r.audio, r.sampleRate)
          rate = r.sampleRate
          totalMs = r.totalMs
        } catch (err: OutOfMemoryError) {
          throw OutOfMemory(err)
        } catch (err: CodedException) {
          throw err
        } catch (err: Throwable) {
          throw SynthFailed(err)
        }
      }
      var format = "wav"
      if (compress && aacUsable()) {
        try {
          AacEncoder.encode(audio, rate, path("$outBase.m4a"))
          format = "m4a"
        } catch (err: Throwable) {
          Log.i(TTS_LOG_TAG, "AAC encoding failed, keeping WAV: ${err.javaClass.simpleName}")
          markAacBroken()
        }
      }
      if (format == "wav") Wav.write(path("$outBase.wav"), audio, rate)
      mapOf("audioSec" to audio.size.toDouble() / rate, "totalMs" to totalMs, "format" to format)
    }

    /** Whether compressed audio is used on this phone (false after it failed once). */
    Function("aacUsable") { aacUsable() }

    /** Called when an .m4a file could not be played: this phone goes back to WAV for good. */
    Function("markAacBroken") { markAacBroken() }

    AsyncFunction("release") {
      releaseEngine()
      System.gc()
      memory()
    }

    /** Starts playing a WAV file; resolves with its duration once playback has started. */
    AsyncFunction("playFile") { file: String, speed: Double? ->
      val f = path(file)
      if (!f.exists()) throw ModelFileMissing(f.name)
      try {
        player.play(f, (speed ?: 1.0).toFloat())
      } catch (e: Throwable) {
        throw CodedException("E_PLAYBACK", "Playback failed: ${e.message}", e)
      }
    }

    Function("stopPlayback") { player.stop() }

    /** Milliseconds until the clip that is playing ends (0 when silent). */
    Function("playbackRemainingMs") { player.remainingMs().toDouble() }
  }
}
