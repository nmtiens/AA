import { describe, expect, it } from 'vitest';
import { nhomCuaUrl, urlVatTu } from './apiVatTu';

describe('nhomCuaUrl: nhóm dữ liệu khiến trang Vật tư tự tải lại', () => {
  it('theo từng trang', () => {
    expect(nhomCuaUrl(null)).toEqual([]);
    expect(nhomCuaUrl(urlVatTu('du-lieu/dong', { trang: 1 }))).toEqual(['material']);
    expect(nhomCuaUrl(urlVatTu('danh-muc/tong'))).toEqual(['material', 'banVt', 'tieuHao']);
    for (const d of ['v2/tong-quan', 'v3/chung-tu', 'v4/ma']) expect(nhomCuaUrl(urlVatTu(d))).toEqual(['material', 'tieuHao', 'tonKhoVt', 'banVt']);
  });
});
