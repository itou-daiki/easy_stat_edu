# KH Coderとの対応と検証

確認日 2026-12-15。KH Coderの公開ソースは
[`7b7fbc1`](https://github.com/ko-ichi-h/khcoder/tree/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006)
を参照した。比較対象は抽出語、共起ネットワーク、外部変数との関係。
KH Coder本体を起動しての同一ファイル比較ではない。

## 処理の対応

1. **語の抽出**　
   KH Coderの[MeCab呼び出し](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/kh_morpho/linux/mecab.pm#L71)
   と[品詞の初期選択](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/gui_widget/hinshi.pm#L52)
   を確認。easyStatは通常、辞書を取得せずブラウザで分割する。MeCabを選ぶと
   [専用ワーカー](../js/analyses/text_mining/mecab_worker.js)でIPADICの基本形と品詞を取得する。
   強制抽出は分割前に適用し、強制語は名詞扱い。学校用複合語の結合と自動候補はMeCab選択時にオフ。
   接尾語、非自立語、代名詞、ひらがなだけの名詞・動詞等はMeCabでは除外する。
   品詞体系、表記の正規化、除外語はeasyStat独自。異なる品詞の同一基本形は集計時にまとめ、最多品詞を表示する。
   同義語の確認はeasyStat独自の処理。抽出後、最小出現数で表示を絞る前に行う。例示リスト、ひらがな・カタカナ、末尾の長音の違いから候補を提示する。文字種や語形だけでは意味を確定せず、原文で確認して選ばれた語のみ全群で統合する。TFは各出現を残し、DF・共起は統合後の語の有無で再計算する。品詞は統合前に絞り込み、表示には最頻の品詞を用いる。
   任意のChatGPT連携では、原文やカテゴリを含めず、確認済みの語の一覧から表記ゆれの提案を依頼する。貼り付け形式は代表語を先頭とした文字列配列の配列（1組2〜10語、最大200組）。既存グループの代表語を選ぶとその構成語も対象になる。未知語、重複する組、「別の語」とした組は除外し、利用者が選んだ組だけを通常の統合処理に渡す。
2. **頻度と集計単位**　
   [開発者の解説](https://github.com/ko-ichi-h/khcoder/discussions/897)を参照。
   抽出語表のTFは延べ出現数、DFは語を含む文書数（1行1文書）。
   共起は「文」または「文書」で有無を数える。最小DFはここで選んだ単位に対して適用する。
   ネットワーク候補は最小TFと最小DFを満たす語をTF、DFの順に並べ、先頭35語（変更可、最大80語）まで。
   係数の同点を残す処理は候補を決めた後の線に対するもの。
3. **語と語**　
   [係数計算](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/plotR/network.pm#L507)
   と[線の選択](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/plotR/network.pm#L643)
   に対応する実装は[helpers.js](../js/analyses/text_mining/helpers.js)。
   Jaccard = 共起した単位数 ÷ 少なくとも一方を含む単位数。
   最小共起回数（初期値1）を満たした正の線がM本、希望本数がK本なら、
   Rの標準分位点（type 7、確率 1 − min(K,M)/M）以上を残す。係数下限を選んだ場合は本数制限なし。
4. **語とカテゴリ**　
   [二部グラフの標準化](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/plotR/network.pm#L554)
   に対応。カテゴリ欠損の行はこの比較から除く。各語と各カテゴリの有無からJaccardを求める。
   調整を選ぶと、ゼロも含めたカテゴリ内の係数平均を引き、全体で元の正の係数の最小値から最大値に再尺度化。
   もとのゼロは線にしない。範囲がゼロの場合は生の係数を使う。
   文書率、調整済み標準化残差、群内の検定に対するBH補正、TF-IDFは別の指標。
   特徴語表は文書率が他群より高い語をJaccard順に掲載し、特徴度の雲は正の残差を使う。
5. **描画**　
   [公式マニュアル図A.32と説明](https://khcoder.net/en/manual_en_v3.pdf#page=55)、
   [語群](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/plotR/network.pm#L772)、
   [配置](https://github.com/ko-ichi-h/khcoder/blob/7b7fbc1ae3b3b59c524189fbcbb1c616cb6ef006/kh_lib/plotR/network.pm#L946)
   を参照。語群は重み付き貪欲併合でモジュラリティ最大の段階を採用。語群内は実線、群間は破線。
   色数を超えた語群も青枠で残す。二部グラフではカテゴリが四角で、語の色は接続先のカテゴリ数。
   Nは描画した点の数、Eは線の数。密度DはKH Coderの `graph.density` に合わせ、二部グラフでも全点の組み合わせ N(N−1)/2 でEを割る。
   easyStatでは小さい円に下限を設け、両図で重み付きFruchterman–Reingold型の配置とラベル衝突の調整を使う。
   KH Coderの連結二部グラフのKamada–Kawai配置、反復回数、色番号、座標は再現対象外。近さだけで関連を判断しない。

## 照合手順

- `npx playwright test tests/unit/text_mining_logic.spec.ts tests/text_mining_verification.spec.ts tests/workflow_quality.spec.ts`
  で、出現有無、同点、係数下限、語群、基本形、KWIC、辞書取得失敗、群比較、画像保存を検証する。
- `datasets/textmining_demo.xlsx` の「今年の抱負」「学年」を指定。文単位のカテゴリ比較図で
  「目標」と「３年」の共通数43、和集合143、元の係数0.301を「線の内訳と計算方法」で確認。
- [igraphのfast greedy](https://r.igraph.org/reference/cluster_fast_greedy.html)と独立に照合した。
  Python igraph 1.0.0で、重み付き無向グラフ120例中119例は全頂点ペアの同群判定が一致。
  38頂点の1例は併合順が異なり1頂点の所属が異なった（QはeasyStat 0.283493、igraph 0.286746）。
  入力生成はseed 512、Park–Miller（16807、法2147483647）。例番号tを0から119、頂点数を5+t%35とし、
  i昇順、j=0からi−1の順で乱数が0.18未満またはj=i−1なら辺を追加、次の乱数+0.02を重みとした。
  分類は解釈の手がかりであり、実装間の完全一致を保証しない。
