// Fieldwatch ESP32 passive Wi-Fi relay.
//
// Scans for nearby Wi-Fi access points and prints one JSON-lines sighting per
// AP over the serial port (115200 baud). Pipe that serial stream into
// companion/relay.py, which forwards it to the fieldwatch-web app over a
// WebSocket.
//
//   ESP32 (Serial)  -->  relay.py  -->  ws://127.0.0.1:8189  -->  fieldwatch-web
//
// Upload with the Arduino IDE (ESP32 board package), open Serial Monitor, then:
//   python relay.py            (on a machine with the ESP32's serial port piped in)
//
// This is passive receive-only scanning: it never transmits, joins, or probes
// any network.
#include <WiFi.h>

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(true);
  delay(100);
}

const char* securityName(wifi_auth_mode_t m) {
  switch (m) {
    case WIFI_AUTH_OPEN: return "OPEN";
    case WIFI_AUTH_WEP: return "WEP";
    case WIFI_AUTH_WPA_PSK: return "WPA-PSK";
    case WIFI_AUTH_WPA2_PSK: return "WPA2-PSK";
    case WIFI_AUTH_WPA_WPA2_PSK: return "WPA/WPA2-PSK";
    case WIFI_AUTH_WPA2_ENTERPRISE: return "WPA2-ENT";
    case WIFI_AUTH_WPA3_PSK: return "WPA3-PSK";
    case WIFI_AUTH_WPA2_WPA3_PSK: return "WPA2/WPA3-PSK";
    case WIFI_AUTH_WAPI_PSK: return "WAPI";
    default: return "UNKNOWN";
  }
}

void printJsonString(const String& s) {
  for (size_t i = 0; i < s.length(); i++) {
    char c = s.charAt(i);
    if (c == '"' || c == '\\') Serial.print('\\');
    Serial.print(c);
  }
}

void loop() {
  int n = WiFi.scanNetworks(false, true);  // sync scan, include hidden SSIDs
  for (int i = 0; i < n; i++) {
    String ssid = WiFi.SSID(i);
    Serial.print("{\"kind\":\"WIFI\",\"mac\":\"");
    Serial.print(WiFi.BSSIDstr(i));
    Serial.print("\",\"name\":\"");
    printJsonString(ssid);
    Serial.print("\",\"rssi\":");
    Serial.print(WiFi.RSSI(i));
    Serial.print(",\"channel\":");
    Serial.print(WiFi.channel(i));
    Serial.print(",\"security\":\"");
    Serial.print(securityName(WiFi.encryptionType(i)));
    Serial.print("\",\"hidden\":");
    Serial.print(ssid.length() == 0 ? "true" : "false");
    Serial.println("}");
  }
  delay(15000);  // rescan every 15 seconds
}
