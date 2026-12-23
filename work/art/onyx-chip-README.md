# NOIR 9 ｜ Regalia
Blender 4.3.2。GLBはメートル単位、Y上、正面+Z。Onyxの中心はチップ中央、高さ約3.55mm、幅約39.1mm。ほかは接地面が原点。Openは高さ約40cm。Blenderファイル内では5種類を横に並べている。個別GLBの配置は原点。王冠は装着先の頭幅と耳の位置に合わせて調整する。
NOIR9-Regalia.html をWebGL対応ブラウザで開きドラッグ。照明はBlenderのレンダーと異なる。各GLBは接写用。多数のチップを卓で使う場合は軽量メッシュ・模様のテクスチャ化とインスタンス描画を推奨。9の刻印はブランド記号で額面ではない。
再生成はこのディレクトリで blender -b -P make.py、blender -b NOIR9-Regalia.blend -P render.py の順。書体はCinzel、ビューアはThree.js r160。各ライセンスを同梱。

対戦卓には OnyxTable.glb を使用。接写用と同じ直径で、側面と数字の意匠は簡略化した。再生成は blender -b -P lite.py 。ビューアとBlenderシーンには接写用を収録。
