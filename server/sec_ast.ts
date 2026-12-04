export type ComparisonOp =
  | 'GreaterThan'
  | 'LessThan'
  | 'Equals'
  | 'GreaterOrEqual'
  | 'LessOrEqual';

export type TradeAction = 'Buy' | 'Sell';
export type LogicalOp = 'And' | 'Or';

export type AstNode =
  | {
      type: 'PriceThreshold';
      data: {
        asset: string;
        op: ComparisonOp;
        value: number;
      };
    }
  | {
      type: 'ExecutionAction';
      data: {
        action: TradeAction;
        amount: number;
        asset: string;
      };
    }
  | {
      type: 'RiskCheck';
      data: {
        stopLossPct: number;
        takeProfitPct: number;
      };
    }
  | {
      type: 'Composite';
      data: {
        op: LogicalOp;
        left: AstNode;
        right: AstNode;
      };
    };

export interface AstEvalTrace {
  matched: boolean;
  logs: string[];
}

export class AstEvaluator {
  static evaluate(node: AstNode, currentPrice: number): AstEvalTrace {
    const logs: string[] = [];

    const evalRecursive = (n: AstNode): boolean => {
      switch (n.type) {
        case 'PriceThreshold': {
          const { asset, op, value } = n.data;
          let matched = false;
          switch (op) {
            case 'GreaterThan':
              matched = currentPrice > value;
              break;
            case 'LessThan':
              matched = currentPrice < value;
              break;
            case 'Equals':
              matched = Math.abs(currentPrice - value) < 1e-6;
              break;
            case 'GreaterOrEqual':
              matched = currentPrice >= value;
              break;
            case 'LessOrEqual':
              matched = currentPrice <= value;
              break;
          }
          logs.push(
            `[AST EVAL] Asset=${asset} Price=$${currentPrice.toFixed(2)} ${op} $${value.toFixed(2)} -> ${matched}`
          );
          return matched;
        }
        case 'ExecutionAction': {
          const { action, amount, asset } = n.data;
          logs.push(`[AST EVAL] Validated execution action: ${action.toUpperCase()} ${amount} ${asset}`);
          return true;
        }
        case 'RiskCheck': {
          const { stopLossPct, takeProfitPct } = n.data;
          logs.push(
            `[AST EVAL] Risk parameters loaded -> StopLoss=${stopLossPct}%, TakeProfit=${takeProfitPct}%`
          );
          return true;
        }
        case 'Composite': {
          const leftRes = evalRecursive(n.data.left);
          const rightRes = evalRecursive(n.data.right);
          const finalRes = n.data.op === 'And' ? leftRes && rightRes : leftRes || rightRes;
          logs.push(`[AST EVAL] Composite (${n.data.op}) -> ${finalRes}`);
          return finalRes;
        }
      }
    };

    const matched = evalRecursive(node);
    return { matched, logs };
  }

  static translateNaturalIntent(prompt: string, defaultSymbol = 'SOLUSDT'): AstNode {
    const text = prompt.trim();
    const upper = text.toUpperCase();

    const assetMatch = upper.match(/\b(SOLUSDT|BTCUSDT|ETHUSDT|SOL|BTC|ETH)\b/);
    const rawAsset = assetMatch ? assetMatch[1] : defaultSymbol;
    const asset = rawAsset.endsWith('USDT') ? rawAsset : `${rawAsset}USDT`;

    // RiskCheck intent
    const slMatch = text.match(/stop\s*loss\s*(\d+(?:\.\d+)?)/i);
    const tpMatch = text.match(/take\s*profit\s*(\d+(?:\.\d+)?)/i);
    if (slMatch || tpMatch) {
      return {
        type: 'RiskCheck',
        data: {
          stopLossPct: slMatch ? parseFloat(slMatch[1]) : 1.5,
          takeProfitPct: tpMatch ? parseFloat(tpMatch[1]) : 3.0,
        },
      };
    }

    // Composite threshold + action
    const cmpMatch = text.match(/(>=|<=|>|<|==|above|below|under|over)\s*\$?\s*(\d+(?:\.\d+)?)/i);
    const actionMatch = text.match(/\b(buy|sell|comprar|vender)\b(?:\s+(\d+(?:\.\d+)?))?/i);

    if (cmpMatch && actionMatch) {
      const opToken = cmpMatch[1].toLowerCase();
      const op: ComparisonOp =
        opToken === '>' || opToken === 'above' || opToken === 'over'
          ? 'GreaterThan'
          : opToken === '<' || opToken === 'below' || opToken === 'under'
            ? 'LessThan'
            : opToken === '>='
              ? 'GreaterOrEqual'
              : opToken === '<='
                ? 'LessOrEqual'
                : 'Equals';

      const sideWord = actionMatch[1].toLowerCase();
      const action: TradeAction = sideWord === 'sell' || sideWord === 'vender' ? 'Sell' : 'Buy';
      const amount = actionMatch[2] ? parseFloat(actionMatch[2]) : 0.15;

      return {
        type: 'Composite',
        data: {
          op: 'And',
          left: {
            type: 'PriceThreshold',
            data: {
              asset,
              op,
              value: parseFloat(cmpMatch[2]),
            },
          },
          right: {
            type: 'ExecutionAction',
            data: {
              action,
              amount,
              asset,
            },
          },
        },
      };
    }

    if (cmpMatch) {
      const opToken = cmpMatch[1].toLowerCase();
      const op: ComparisonOp =
        opToken === '>' || opToken === 'above' || opToken === 'over'
          ? 'GreaterThan'
          : opToken === '<' || opToken === 'below' || opToken === 'under'
            ? 'LessThan'
            : opToken === '>='
              ? 'GreaterOrEqual'
              : opToken === '<='
                ? 'LessOrEqual'
                : 'Equals';
      return {
        type: 'PriceThreshold',
        data: {
          asset,
          op,
          value: parseFloat(cmpMatch[2]),
        },
      };
    }

    if (actionMatch) {
      const sideWord = actionMatch[1].toLowerCase();
      const action: TradeAction = sideWord === 'sell' || sideWord === 'vender' ? 'Sell' : 'Buy';
      const amount = actionMatch[2] ? parseFloat(actionMatch[2]) : 0.15;
      return {
        type: 'ExecutionAction',
        data: { action, amount, asset },
      };
    }

    return {
      type: 'PriceThreshold',
      data: {
        asset,
        op: 'GreaterThan',
        value: asset.startsWith('BTC') ? 60000 : asset.startsWith('ETH') ? 1600 : 75,
      },
    };
  }
}
