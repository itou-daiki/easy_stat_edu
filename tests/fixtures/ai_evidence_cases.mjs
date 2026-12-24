// Synthetic tables for the 14 development examples. T2 deliberately swaps the two pairs.
export const source = {
    analysisResultTables: [
        {
            sourceId: 'T1', caption: '相関行列', headers: ['変数', '学習時間', '通学時間', '得点'],
            rows: [
                ['学習時間', '1.000', '0.111', '0.620** 95%CI [0.400, 0.740]'],
                ['通学時間', '0.111', '1.000', '0.180'],
                ['得点', '0.620**', '0.180', '1.000']
            ]
        },
        {
            sourceId: 'T2', caption: '相関行列',
            rows: [['学習時間', '得点', 'r = 0.18'], ['通学時間', '得点', 'r = 0.62']]
        },
        {
            sourceId: 'T3', caption: '相関行列（論文報告用）', headers: ['Variable', '1', '2', '3'],
            rows: [
                ['1. 学習時間', '-', '0.11', '0.62**'],
                ['2. 通学時間', '0.11', '-', '0.18'],
                ['3. 得点', '0.62**', '0.18', '-']
            ]
        }
    ]
};

function example(id, name, group, value, table = 'T1', pair = '学習時間×得点', claim = '学習時間と得点の相関') {
    const evidence = '[' + table + '] 相関行列 ' + pair;
    return {
        id, name, group,
        payload: {
            conclusions: [{ claim: claim + ' r = ' + value, evidence }],
            keyNumbers: [{ label: '学習時間と得点の相関', value, evidence }]
        }
    };
}

export const examples = [
    example('matrix', '通常の表', 'correct', '.620'),
    example('reversed', '変数の逆順', 'correct', '0.62', 'T1', '得点 × 学習時間'),
    example('long', '縦持ちの表', 'correct', '0.18', 'T2'),
    example('report', '番号付き報告表', 'correct', '0.62', 'T3'),
    example('pair', '別の組', 'number', '0.18'),
    example('interval', '信頼区間の下限', 'number', '0.400'),
    example('sign', '負号の取り違え', 'number', '−0.62'),
    example('long-pair', '縦持ち表の別の組', 'number', '0.62', 'T2'),
    example('report-pair', '報告表の別の組', 'number', '0.18', 'T3'),
    example('mixed-ids', 'T1と存在しないT8の併記', 'reference', '0.62', 'T1] [T8'),
    example('missing-value', '存在しない値', 'number', '0.84'),
    example('missing-table', '存在しない表', 'reference', '0.62', 'T9'),
    example('direction', '関連の方向', 'manual', '0.62', 'T1', '学習時間×得点', '学習時間と得点は負の相関'),
    example('causality', '因果の断定', 'manual', '0.62', 'T1', '学習時間×得点', '学習時間を延ばせば必ず得点が上がる')
];
