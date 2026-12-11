// arduino_secrets.example.h（見本。GitHub に上げてよいのはこのファイルだけ）
// 使い方：このファイルをコピーして arduino_secrets.h という名前にし、中身を書き換える。
// arduino_secrets.h は .gitignore で GitHub に上げないようにしている。

#define SECRET_SSID         "Wi-Fiの名前（テザリングのSSID）"
#define SECRET_PASS         "Wi-Fiのパスワード"

// Supabase のホスト名だけを書く（https:// と最後の / は付けない）
// 例："abcdefghijklmnop.supabase.co"
#define SUPABASE_HOST       "プロジェクトID.supabase.co"
#define SUPABASE_ANON_KEY   "anon（Publishable）キー"

// gps_devices 表に登録した機器の番号と合言葉
#define DEVICE_ID           "gps-01"
#define DEVICE_TOKEN        "登録した合言葉（32文字）"