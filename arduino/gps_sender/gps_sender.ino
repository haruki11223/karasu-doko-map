// GPS の位置を1秒ごとに取り、5件たまったら Wi-Fi で Supabase に送る
// 配線：GPS 5V→5V、GND→GND、TXD→D0（RX）。RXD と 1PPS はつながない
// 送り先：Supabase の関数 insert_gps_points（supabase/gps.sql）
// 位置を送れない状態が60秒続いたら、生存確認（insert_gps_heartbeat）だけを送る
// 秘密の情報は arduino_secrets.h に書く（GitHub に上げない）
// Wi-Fi は arduino_secrets.h の WIFI_LIST に複数登録でき、見つかったものの中で電波の強いものにつなぐ

#include <WiFiS3.h>
#include <WiFiSSLClient.h>
#include <TinyGPSPlus.h>
#include "arduino_secrets.h"

const int POINTS_PER_SEND = 5;   // 何件たまったら送るか
const int BUFFER_SIZE = 10;      // 送れなかったときに、一時的にためておける最大件数
const unsigned long RETRY_WAIT_MS = 5000;  // 送信に失敗したら、次に試すまで待つ時間
const unsigned long HEARTBEAT_MS = 60000;  // 位置を送れない状態がこれだけ続いたら、生存確認を送る
const unsigned long STATUS_PRINT_MS = 10000;  // シリアルモニタに状態を表示する間隔

TinyGPSPlus gps;
// GSV の3番目の項目＝見えている衛星の数
TinyGPSCustom satsInView(gps, "GPGSV", 3);

WiFiSSLClient client;

// 送る前の1件分のデータ
struct GpsPoint {
  char recordedAt[25];   // "2026-12-11T05:00:00.00Z"
  double lat;
  double lng;
  int satsUsed;
  int satsInView;
  float hdop;
};

GpsPoint buffer[BUFFER_SIZE];
int bufferCount = 0;
long lastSecondKey = -1;   // 同じ秒のデータを2回入れないための印
unsigned long droppedPoints = 0;
unsigned long lastFailedAt = 0;
bool lastSendFailed = false;
unsigned long lastSentAt = 0;        // 最後に Supabase に届いた時刻（位置でも生存確認でも）
bool everSent = false;
unsigned long lastStatusPrintAt = 0;

// GPS から届いた文字を、届いた分だけ解析する（通信中もこまめに呼ぶ）
void feedGps() {
  while (Serial1.available()) {
    gps.encode(Serial1.read());
  }
}

const int WIFI_COUNT = sizeof(WIFI_LIST) / sizeof(WIFI_LIST[0]);

// GPS を読み続けながら、指定した時間だけ待つ
void waitWithGps(unsigned long ms) {
  unsigned long start = millis();
  while (millis() - start < ms) {
    feedGps();
    delay(10);
  }
}

// 周りの Wi-Fi を探し、WIFI_LIST に登録してあるものを電波の強い順に並べる
// 戻り値：見つかった数。order[] に WIFI_LIST の番号が入る
int findKnownNetworks(int order[], long rssi[]) {
  int found = 0;
  int n = WiFi.scanNetworks();
  for (int i = 0; i < n; i++) {
    const char *ssid = WiFi.SSID(i);
    long signal = WiFi.RSSI(i);
    for (int k = 0; k < WIFI_COUNT; k++) {
      if (strcmp(ssid, WIFI_LIST[k].ssid) != 0) continue;
      // 同じ名前がすでにあれば、強いほうの電波だけ残す
      bool already = false;
      for (int j = 0; j < found; j++) {
        if (order[j] == k) {
          if (signal > rssi[j]) rssi[j] = signal;
          already = true;
        }
      }
      if (!already && found < WIFI_COUNT) {
        order[found] = k;
        rssi[found] = signal;
        found++;
      }
    }
  }
  // 電波の強い順に並べ替える
  for (int a = 0; a < found; a++) {
    for (int b = a + 1; b < found; b++) {
      if (rssi[b] > rssi[a]) {
        int t = order[a]; order[a] = order[b]; order[b] = t;
        long r = rssi[a]; rssi[a] = rssi[b]; rssi[b] = r;
      }
    }
  }
  return found;
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  int order[WIFI_COUNT];
  long rssi[WIFI_COUNT];

  while (WiFi.status() != WL_CONNECTED) {
    Serial.println("登録してある Wi-Fi を探しています…");
    int found = findKnownNetworks(order, rssi);
    if (found == 0) {
      Serial.println("登録してある Wi-Fi が見つかりません。5秒後にもう一度探します");
      waitWithGps(5000);
      continue;
    }

    // 電波の強いものから順に試す
    for (int i = 0; i < found && WiFi.status() != WL_CONNECTED; i++) {
      const WifiCredential &w = WIFI_LIST[order[i]];
      Serial.print("Wi-Fi に接続中: ");
      Serial.print(w.ssid);
      Serial.print("（電波 ");
      Serial.print(rssi[i]);
      Serial.println(" dBm）");
      WiFi.begin(w.ssid, w.pass);
      unsigned long start = millis();
      while (millis() - start < 10000 && WiFi.status() != WL_CONNECTED) {
        feedGps();
        delay(10);
      }
      if (WiFi.status() != WL_CONNECTED) {
        Serial.print("  つながりませんでした（状態コード: ");
        Serial.print(WiFi.status());
        Serial.println("）");
      }
    }
  }

  // IP アドレスが割り当てられるまで少し待つ
  unsigned long start = millis();
  while (WiFi.localIP() == IPAddress(0, 0, 0, 0) && millis() - start < 5000) {
    feedGps();
    delay(10);
  }
  Serial.print("Wi-Fi 接続完了: ");
  Serial.print(WiFi.SSID());
  Serial.print("  IP: ");
  Serial.println(WiFi.localIP());
}

// 測位できていて、新しい秒のデータなら、バッファに1件入れる
void collectPoint() {
  if (!gps.location.isValid() || !gps.date.isValid() || !gps.time.isValid()) return;
  if (gps.location.age() > 1500) return;   // 古い位置は使わない

  long secondKey = (long)gps.time.hour() * 3600 + gps.time.minute() * 60 + gps.time.second();
  if (secondKey == lastSecondKey) return;
  lastSecondKey = secondKey;

  // バッファがいっぱいなら、いちばん古い1件を捨てる
  if (bufferCount == BUFFER_SIZE) {
    for (int i = 1; i < BUFFER_SIZE; i++) buffer[i - 1] = buffer[i];
    bufferCount--;
    droppedPoints++;
  }

  GpsPoint &p = buffer[bufferCount];
  snprintf(p.recordedAt, sizeof(p.recordedAt), "%04d-%02d-%02dT%02d:%02d:%02d.%02dZ",
           gps.date.year(), gps.date.month(), gps.date.day(),
           gps.time.hour(), gps.time.minute(), gps.time.second(), gps.time.centisecond());
  p.lat = gps.location.lat();
  p.lng = gps.location.lng();
  p.satsUsed = gps.satellites.isValid() ? (int)gps.satellites.value() : -1;
  p.satsInView = satsInView.isValid() ? atoi(satsInView.value()) : -1;
  p.hdop = gps.hdop.isValid() ? (float)gps.hdop.hdop() : -1;
  bufferCount++;

  Serial.print("取得: ");
  Serial.print(p.recordedAt);
  Serial.print("  衛星 ");
  Serial.print(p.satsUsed);
  Serial.print("/");
  Serial.print(p.satsInView);
  Serial.print("  HDOP ");
  Serial.print(p.hdop, 2);
  Serial.print("  （たまっている件数: ");
  Serial.print(bufferCount);
  Serial.println("）");
}

// 送る件数分の JSON を作る
String buildBody(int count) {
  String body = "{\"p_device_id\":\"";
  body += DEVICE_ID;
  body += "\",\"p_token\":\"";
  body += DEVICE_TOKEN;
  body += "\",\"p_points\":[";
  for (int i = 0; i < count; i++) {
    GpsPoint &p = buffer[i];
    if (i > 0) body += ",";
    body += "{\"recorded_at\":\"";
    body += p.recordedAt;
    body += "\",\"lat\":";
    body += String(p.lat, 6);
    body += ",\"lng\":";
    body += String(p.lng, 6);
    body += ",\"sats_used\":";
    body += (p.satsUsed >= 0) ? String(p.satsUsed) : String("null");
    body += ",\"sats_in_view\":";
    body += (p.satsInView >= 0) ? String(p.satsInView) : String("null");
    body += ",\"hdop\":";
    body += (p.hdop >= 0) ? String(p.hdop, 2) : String("null");
    body += "}";
  }
  body += "]}";
  return body;
}

// Supabase の関数（RPC）に JSON を送る。成功（HTTP 200）したら true
bool postRpc(const char *functionName, const String &body, int count) {
  connectWiFi();

  if (!client.connected()) {
    Serial.println("Supabase に接続中…");
    if (!client.connect(SUPABASE_HOST, 443)) {
      Serial.println("接続に失敗しました");
      return false;
    }
  }

  client.print("POST /rest/v1/rpc/");
  client.print(functionName);
  client.println(" HTTP/1.1");
  client.print("Host: ");
  client.println(SUPABASE_HOST);
  client.print("apikey: ");
  client.println(SUPABASE_ANON_KEY);
  client.print("Authorization: Bearer ");
  client.println(SUPABASE_ANON_KEY);
  client.println("Content-Type: application/json");
  client.println("Connection: keep-alive");
  client.print("Content-Length: ");
  client.println(body.length());
  client.println();
  client.print(body);

  // 返事の1行目（例：HTTP/1.1 200 OK）と、本文の長さを読む
  unsigned long start = millis();
  String statusLine = "";
  int contentLength = -1;
  bool headersDone = false;
  while (!headersDone && millis() - start < 10000) {
    feedGps();
    if (!client.available()) {
      if (!client.connected()) break;
      delay(1);
      continue;
    }
    String line = client.readStringUntil('\n');
    line.trim();
    if (statusLine.length() == 0) {
      statusLine = line;
    } else if (line.length() == 0) {
      headersDone = true;
    } else if (line.startsWith("Content-Length:") || line.startsWith("content-length:")) {
      contentLength = line.substring(line.indexOf(':') + 1).toInt();
    }
  }

  // 本文（保存した件数、またはエラーの内容）を読む
  String response = "";
  if (contentLength > 0) {
    while ((int)response.length() < contentLength && millis() - start < 10000) {
      feedGps();
      while (client.available() && (int)response.length() < contentLength) {
        response += (char)client.read();
      }
    }
  } else {
    // 長さが分からないときは、2秒間だけ届いた分を読んで、つなぎ直す
    unsigned long readStart = millis();
    while (millis() - readStart < 2000 && response.length() < 500) {
      feedGps();
      while (client.available() && response.length() < 500) {
        response += (char)client.read();
      }
    }
    client.stop();
  }

  Serial.print("送信（");
  Serial.print(functionName);
  if (count > 0) {
    Serial.print("、");
    Serial.print(count);
    Serial.print(" 件");
  }
  Serial.print("） → ");
  Serial.print(statusLine);
  Serial.print("  返事: ");
  Serial.println(response);

  bool ok = statusLine.indexOf(" 200 ") > 0;
  if (ok) {
    lastSentAt = millis();
    everSent = true;
  } else {
    client.stop();   // うまくいかなかったときは、次回つなぎ直す
  }
  return ok;
}

bool sendPoints(int count) {
  return postRpc("insert_gps_points", buildBody(count), count);
}

// 生存確認：位置は送らず、機器の状態だけを送る
bool sendHeartbeat() {
  int satsInViewValue = satsInView.isValid() ? atoi(satsInView.value()) : -1;
  long rssi = WiFi.RSSI();

  String body = "{\"p_device_id\":\"";
  body += DEVICE_ID;
  body += "\",\"p_token\":\"";
  body += DEVICE_TOKEN;
  body += "\",\"p_uptime_s\":";
  body += String(millis() / 1000);
  body += ",\"p_gps_chars\":";
  body += String(gps.charsProcessed());
  body += ",\"p_sats_in_view\":";
  body += (satsInViewValue >= 0) ? String(satsInViewValue) : String("null");
  body += ",\"p_has_fix\":";
  body += gps.location.isValid() ? "true" : "false";
  body += ",\"p_wifi_rssi\":";
  body += (rssi < 0 && rssi >= -127) ? String(rssi) : String("null");
  body += "}";
  return postRpc("insert_gps_heartbeat", body, 0);
}

// 10秒ごとに、シリアルモニタに今の状態を表示する（室内で測位できないときの確認用）
void printStatus() {
  if (millis() - lastStatusPrintAt < STATUS_PRINT_MS) return;
  lastStatusPrintAt = millis();
  Serial.print("[状態] GPS から受け取った文字数: ");
  Serial.print(gps.charsProcessed());
  Serial.print("  見えている衛星: ");
  Serial.print(satsInView.isValid() ? satsInView.value() : "不明");
  Serial.print("  測位: ");
  Serial.print(gps.location.isValid() ? "できている" : "まだ");
  Serial.print("  Wi-Fi: ");
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("接続中（");
    Serial.print(WiFi.SSID());
    Serial.print("）");
  } else {
    Serial.print("未接続");
  }
  Serial.print("  最後に届いてから: ");
  if (everSent) {
    Serial.print((millis() - lastSentAt) / 1000);
    Serial.println(" 秒");
  } else {
    Serial.println("まだ一度も届いていない");
  }
}

void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  delay(1000);
  Serial.println("GPS 送信プログラム開始");
  connectWiFi();
  sendHeartbeat();   // 起動したことを知らせる（Wi-Fi と Supabase につながるかの確認にもなる）
}

void loop() {
  feedGps();
  collectPoint();

  bool waiting = lastSendFailed && (millis() - lastFailedAt < RETRY_WAIT_MS);
  if (bufferCount >= POINTS_PER_SEND && !waiting) {
    int count = bufferCount;
    if (sendPoints(count)) {
      // 送った分をバッファから取り除く
      for (int i = count; i < bufferCount; i++) buffer[i - count] = buffer[i];
      bufferCount -= count;
      lastSendFailed = false;
    } else {
      lastSendFailed = true;
      lastFailedAt = millis();
    }
    if (droppedPoints > 0) {
      Serial.print("送れずに捨てた件数（合計）: ");
      Serial.println(droppedPoints);
    }
  }

  // 位置を送れない状態が60秒続いたら、生存確認を送る
  waiting = lastSendFailed && (millis() - lastFailedAt < RETRY_WAIT_MS);
  if (!waiting && millis() - lastSentAt >= HEARTBEAT_MS) {
    if (!sendHeartbeat()) {
      lastSendFailed = true;
      lastFailedAt = millis();
    }
  }

  printStatus();
}