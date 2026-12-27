import {it,expect} from 'vitest';
import goldens from './fixtures/expeditionGolden136.json';
import {runV7Adaptive,type V7Strategy} from '../../tools/qa/trial-v7-adaptive-pilot';
it('preserves 12 v1.36 martial full-route hashes from pre-item-set 64-route balance audit',()=>{
 for(const expected of goldens){const result=runV7Adaptive(expected.seed,'martial',expected.policy as V7Strategy);expect({seed:result.seed,policy:result.policy,hash:result.hash,won:result.won,floor:result.floor,hp:result.hp}).toEqual(expected);}
},180000);
