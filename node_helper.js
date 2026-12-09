const path = require("path")
const {exec, spawn} = require("child_process")

var NodeHelper = require('node_helper')

module.exports = NodeHelper.create({

  start: function() {
    this.config = {}
    this.gestureSequence = ""
    this.commandTimer = null
    this.restartTimer = null
    this.shell = null
    this.stopped = false
  },

  stop: function() {
    this.stopped = true
    clearTimeout(this.commandTimer)
    clearTimeout(this.restartTimer)
    this.log("[GESTURE] Finishing...")
    if (this.shell) {
      this.shell.kill()
    }
  },

  socketNotificationReceived: function (noti, payload) {
    switch (noti) {
      case "INIT":
        this.job(payload)
        break
      case "SHELLEXEC":
        exec(payload, (e)=>{
          this.log("[GESTURE] Shell command: " + payload)
          if (e) console.log(e)
        })
        break
    }
  },

  log : function(obj) {
    if (this.config.verbose) {
      console.log(obj)
    }
  },

  job: function(config) {
    this.config = config
    this.stopped = false
    var map = this.config.gestureMapFromTo
    var py = path.resolve(__dirname, "py", "gesture_print.py")
    var output = ""
    this.shell = spawn(this.config.pythonPath, ["-u", py])

    this.shell.stdout.setEncoding("utf8")
    this.shell.stdout.on("data", (chunk)=>{
      output += chunk
      var lines = output.split(/\r?\n/)
      output = lines.pop()
      for (const message of lines) {
        this.log("[GESTURE] ORIGIN:" + message)
        var gesture = (Object.prototype.hasOwnProperty.call(map, message)) ? map[message] : null
        if (gesture) {
          this.gestureProcess(gesture)
        }
      }
    })

    this.shell.stderr.setEncoding("utf8")
    this.shell.stderr.on("data", (message)=>{
      this.log(message.trim())
    })

    this.shell.on("error", (error)=>{
      this.log(error.message)
      this.log("[GESTURE] Gesture script is finished.")
    })

    this.shell.on("close", ()=>{
      this.shell = null
      if (this.stopped) return
      this.restartTimer = setTimeout(()=>{
        if (this.stopped) return
        this.log("[GESTURE] Python script is terminated. It will restart soon.")
        this.job(config)
      }, 500)
    })
  },

  gestureProcess: function(gesture) {
    clearTimeout(this.commandTimer)
    this.commandTimer = null
    if (gesture == this.config.cancelGesture) {
      this.log("[GESTURE] Cancel: " + this.gestureSequence)
      this.sendSocketNotification("CANCEL", {
        last: gesture,
        sequence: this.gestureSequence,
      })
      this.gestureSequence = ""
      clearTimeout(this.commandTimer)
    } else {
      this.gestureSequence += (this.gestureSequence) ? ("-" + gesture) : gesture
      this.log("[GESTURE] Ongoing: " + this.gestureSequence)
      this.sendSocketNotification("ONGOING", {
        last:gesture,
        sequence: this.gestureSequence,
      })
      this.log("[GESTURE] Timer reset")
      this.commandTimer = setTimeout(()=>{
        this.log("[GESTURE] Finish: " + this.gestureSequence)
        this.sendSocketNotification("FINISH", {
          last:gesture,
          sequence: this.gestureSequence,
        })
        this.gestureSequence = ""
      }, this.config.recognitionTimeout)

    }
  },
})
