// arduino_secrets.example.h（見本。GitHub に上げてよいのはこのファイルだけ）
// 使い方：このファイルをコピーして arduino_secrets.h という名前にし、中身を書き換える。
// arduino_secrets.h は .gitignore で GitHub に上げないようにしている。

// つなぐ Wi-Fi の一覧（名前, パスワード）。何組でも書ける。
// 起動したときと Wi-Fi が切れたときに周りを探し、見つかったものの中で電波がいちばん強いものにつなぐ。
// Wi-Fi の名前は、短い英数字にしておく（日本語・全角文字の名前ではつながらないことがあった）。
struct WifiCredential {
  const char *ssid;
  const char *pass;
};

const WifiCredential WIFI_LIST[] = {
  {"Wi-Fiの名前1（例：学内の Wi-Fi）", "パスワード1"},
  {"Wi-Fiの名前2（例：スマホのテザリング）", "パスワード2"},
};

// Supabase のホスト名だけを書く（https:// と最後の / は付けない）
// 例："abcdefghijklmnop.supabase.co"
#define SUPABASE_HOST       "プロジェクトID.supabase.co"
#define SUPABASE_ANON_KEY   "anon（Publishable）キー"

// gps_devices 表に登録した機器の番号と合言葉
#define DEVICE_ID           "gps-01"
#define DEVICE_TOKEN        "登録した合言葉（32文字）"