window.SANCTUM_CONFIG = {
    "apps":  [
                 {
                     "highlights":  [
                                        "Integracion nativa con sanctum-sync (ws://localhost:8788)",
                                        "Interfaz inspirada en hardware de estudio Sanctum",
                                        "Ejecucion independiente en escritorio Windows"
                                    ],
                     "accent":  "#f59e0b",
                     "id":  "keys",
                     "platform":  "Windows 10/11 (x64)",
                     "version":  "1.1.0",
                     "summary":  "Estacion de teclado y sonido en vivo integrada con el ecosistema Sanctum.",
                     "name":  "Sanctum Keys",
                     "channel":  "CH 01",
                     "portable":  {
                                      "url":  "",
                                      "sha256":  "",
                                      "file":  "",
                                      "size":  ""
                                  },
                     "syncRole":  "Emisor / Receptor MIDI y Cues",
                     "installer":  {
                                       "url":  "",
                                       "sha256":  "",
                                       "file":  "",
                                       "size":  ""
                                   },
                     "requirements":  [
                                          "Windows 10 u 11 de 64 bits",
                                          "Interfaz de audio o controlador MIDI opcional",
                                          "Sanctum Sync local activo en el puerto 8788"
                                      ]
                 },
                 {
                     "highlights":  [
                                        "Sincronizacion en tiempo real con el resto de la suite",
                                        "Coordinacion de secciones y cues via sanctum-sync",
                                        "Estetica modular Sanctum con alto contraste para escenario"
                                    ],
                     "accent":  "#38bdf8",
                     "id":  "director",
                     "platform":  "Windows 10/11 (x64)",
                     "version":  "1.0.0",
                     "summary":  "Modulo de direccion y control de escena para coordinar todo el flujo en vivo.",
                     "name":  "Sanctum Director",
                     "channel":  "CH 02",
                     "portable":  {
                                      "url":  "",
                                      "sha256":  "",
                                      "file":  "",
                                      "size":  ""
                                  },
                     "syncRole":  "Control de Setlist y Cues",
                     "installer":  {
                                       "url":  "",
                                       "sha256":  "db57e097ca742f689533f328e48a09cc0c370558e2b46d0abf78c2d199877736",
                                       "file":  "Sanctum Director Setup 1.0.0.exe",
                                       "size":  "122.6 MB"
                                   },
                     "requirements":  [
                                          "Windows 10 u 11 de 64 bits",
                                          "Conexion en red local opcional para coordinar equipos",
                                          "Puerto local 8788 disponible para sanctum-sync"
                                      ]
                 },
                 {
                     "highlights":  [
                                        "Monitores duales PREVIEW/PROGRAM 16:9 + PROGRAM 9:16 con T-Bar, CUT/AUTO y FTB",
                                        "Mezclador broadcast de 4 canales con EQ y auto-ducking en tiempo real",
                                        "Re-encuadre vertical, clips de 30 s, subtitulos en vivo y marcadores de capitulos",
                                        "Relay multistream FFmpeg (ws://localhost:8787) y hub sanctum-sync (ws://localhost:8788) integrados"
                                    ],
                     "accent":  "#f43f5e",
                     "id":  "stream",
                     "platform":  "Windows 10/11 (x64)",
                     "version":  "2.0.0",
                     "summary":  "Switcher y estudio dual 16:9 + 9:16 con multistream FFmpeg, mezclador de 4 canales y logo bug oficial.",
                     "name":  "Sanctum Stream",
                     "channel":  "CH 03",
                     "portable":  {
                                      "url":  "",
                                      "sha256":  "2c3537654aca33fa3ee1f9800bccacc37d00be6af0cde20c45129bb3d7ca987a",
                                      "file":  "Sanctum-Stream-Portable-2.0.0.exe",
                                      "size":  "80 MB"
                                  },
                     "syncRole":  "Hub WS:8788 + AUTO-DSK",
                     "installer":  {
                                       "url":  "",
                                       "sha256":  "52bef85d9f825d6786059a8d56d9f1dea21f5d0dda81d4723a65070bb4c7864c",
                                       "file":  "Sanctum Stream Setup 2.0.0.exe",
                                       "size":  "80.3 MB"
                                   },
                     "requirements":  [
                                          "Windows 10 u 11 de 64 bits",
                                          "FFmpeg instalado en PATH para transmision RTMP multistream",
                                          "Camara/captura de pantalla y puertos locales 8787 / 8788 libres"
                                      ]
                 },
                 {
                     "highlights":  [
                                        "Envio en vivo de letras y secciones por sanctum-sync",
                                        "Compatible con AUTO-DSK en Sanctum Stream",
                                        "Operacion independiente con identidad visual Sanctum"
                                    ],
                     "accent":  "#34d399",
                     "id":  "lyrics",
                     "platform":  "Windows 10/11 (x64)",
                     "version":  "1.1.0",
                     "summary":  "Modulo de letras y cues textuales sincronizados al instante con el resto de apps Sanctum.",
                     "name":  "Sanctum Lyrics",
                     "channel":  "CH 04",
                     "portable":  {
                                      "url":  "",
                                      "sha256":  "",
                                      "file":  "",
                                      "size":  ""
                                  },
                     "syncRole":  "Emisor de Letras / Lower-Thirds",
                     "installer":  {
                                       "url":  "",
                                       "sha256":  "",
                                       "file":  "",
                                       "size":  ""
                                   },
                     "requirements":  [
                                          "Windows 10 u 11 de 64 bits",
                                          "Segunda pantalla o proyector opcional para salida en sala",
                                          "Puerto local 8788 disponible para sanctum-sync"
                                      ]
                 }
             ],
    "brand":  {
                  "updatedAt":  "2026-12-18",
                  "title":  "Sanctum Audio Suite",
                  "logoSrc":  "./assets/sanctum-logo.png",
                  "subtitle":  "Centro de descargas oficial del ecosistema para Windows x64.",
                  "syncPort":  8788
              }
};
