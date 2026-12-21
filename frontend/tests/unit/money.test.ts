import { describe, expect, it } from 'vitest';
import {
  compareMoney,
  isMoneyText,
  moneyToInput,
  parseMoney,
  paiseFromText,
  percentOf,
  sumMoney,
  toPaise,
} from '@/lib/money';

describe('money', () => {
  it('parses typed amounts exactly', () => {
    expect(parseMoney('1250.5')).toBe(1250.5);
    expect(parseMoney('0.1')).toBe(0.1);
    expect(paiseFromText('1,250.50')).toBe(125050);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('12.345')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(isMoneyText('99999999999.99')).toBe(true);
    expect(isMoneyText('1e5')).toBe(false);
  });

  it('adds without floating-point drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney(0.1, 0.2)).toBe(0.3);
    expect(sumMoney('19.99', '0.01', null, undefined)).toBe(20);
  });

  it('rounds paise half up and handles API strings', () => {
    expect(toPaise(1.005)).toBe(101);
    expect(toPaise('250.10')).toBe(25010);
    expect(toPaise(-1.005)).toBe(-101);
    expect(toPaise(null)).toBe(0);
    expect(toPaise('abc')).toBe(0);
  });

  it('computes a percentage (GST) to the paisa', () => {
    expect(percentOf(25000, 5)).toBe(1250);
    expect(percentOf('99.99', 18)).toBe(18);
    expect(percentOf(1.5, 12)).toBe(0.18);
  });

  it('compares exactly', () => {
    expect(compareMoney(0.1 + 0.2, 0.3)).toBe(0);
    expect(compareMoney('10', 10.01)).toBe(-1);
    expect(compareMoney(11, '10.99')).toBe(1);
  });

  it('formats for an input box', () => {
    expect(moneyToInput(250)).toBe('250');
    expect(moneyToInput('250.5')).toBe('250.50');
    expect(moneyToInput(null)).toBe('');
  });
});
