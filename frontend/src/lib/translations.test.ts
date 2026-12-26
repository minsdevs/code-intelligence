import { expect, it } from 'vitest'
import { en, ko } from './translations'

it('defines the same keys in both languages', () => {
  expect(Object.keys(ko).sort()).toEqual(Object.keys(en).sort())
})

it('never mentions money', () => {
  const money = /\$|\b(usd|dollars?|costs?|prices?|spending)\b|비용|가격|지출|금액|달러/i
  for (const dict of [en, ko]) {
    expect(Object.entries(dict).filter(([, text]) => money.test(text))).toEqual([])
  }
})
