import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import { PrescriptionImageService } from './prescription-image.service';
import { PRESCRIPTION_IMAGE } from './prescription-image.constants';

describe('PrescriptionImageService', () => {
  let service: PrescriptionImageService;
  let http: HttpTestingController;
  const file = (name: string, size = 1000, type = 'image/png') => {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: size });
    return f;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(PrescriptionImageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the study concept uuid', () => {
    expect(PRESCRIPTION_IMAGE.CONCEPT_UUID).toBe('32ebd4cf-f195-4cc3-b88d-734e827f2eea');
  });

  it('accepts jpg, jpeg and png up to 5 MB, case-insensitively', () => {
    expect(service.validate(file('a.jpg', 100, 'image/jpeg'))).toBeNull();
    expect(service.validate(file('A.JPEG', 100, 'image/jpeg'))).toBeNull();
    expect(service.validate(file('a.PNG', PRESCRIPTION_IMAGE.MAX_FILE_SIZE))).toBeNull();
    expect(service.validate(file('a.png', 100, ''))).toBeNull();
  });

  it('rejects wrong type, wrong mime, oversize, empty, null and malformed files', () => {
    expect(service.validate(file('a.pdf'))).toContain('Invalid file type');
    expect(service.validate(file('a.gif', 100, 'image/gif'))).toContain('Invalid file type');
    expect(service.validate(file('a.png', 100, 'application/pdf'))).toContain('Invalid file type');
    expect(service.validate(file('a.png', PRESCRIPTION_IMAGE.MAX_FILE_SIZE + 1))).toContain('exceeds');
    expect(service.validate(file('a.png', 0))).toContain('empty');
    expect(service.validate(null)).toBe('No file selected');
    expect(service.validate(undefined)).toBe('No file selected');
    expect(service.validate({ name: 5, size: 1 } as any)).toBe('No file selected');
    expect(service.validate({ name: 'a.png', type: 'image/png', size: 'big' } as any)).toContain('empty');
  });

  it('returns an empty list without calling the API when ids are missing', () => {
    let out: any;
    service.list('', 'v1').subscribe(r => out = r);
    expect(out).toEqual([]);
    service.list('p1', '').subscribe(r => out = r);
    expect(out).toEqual([]);
  });

  it('lists only obs of the visit and tolerates malformed obs and responses', () => {
    let out: any;
    service.list('p1', 'v1').subscribe(r => out = r);
    const req = http.expectOne(r => r.url.startsWith(`${environment.baseURL}/obs?patient=p1&concept=${PRESCRIPTION_IMAGE.CONCEPT_UUID}`));
    req.flush({ results: [
      { uuid: 'o1', display: 'Prescription Image: rx.png', concept: { display: 'Prescription Image' }, encounter: { visit: { uuid: 'v1' } } },
      { uuid: 'o2', display: 'x', encounter: { visit: { uuid: 'other' } } },
      { display: 'no uuid', encounter: { visit: { uuid: 'v1' } } },
      null,
      { uuid: 'o3', encounter: { visit: { uuid: 'v1' } } },
      { uuid: 'o4', display: 5, concept: 7, encounter: { visit: { uuid: 'v1' } } }
    ] });
    expect(out.map((i: any) => i.uuid)).toEqual(['o1', 'o3', 'o4']);
    expect(out[0].fileName).toBe('rx.png');
    expect(out[0].src).toBe(`${environment.baseURL}/obs/o1/value`);
    expect(out[1].fileName).toBe(PRESCRIPTION_IMAGE.DEFAULT_FILE_NAME);
    expect(out[2].fileName).toBe(PRESCRIPTION_IMAGE.DEFAULT_FILE_NAME);
  });

  it('returns an empty list for a response without results', () => {
    let out: any;
    service.list('p1', 'v1').subscribe(r => out = r);
    http.expectOne(r => r.url.includes('/obs?patient=p1')).flush(null);
    expect(out).toEqual([]);
  });

  it('uploads a complex obs on the encounter with the concept', () => {
    let out: any;
    service.upload(file('rx.png'), 'p1', 'enc1').subscribe(r => out = r);
    const req = http.expectOne(`${environment.baseURL}/obs`);
    expect(req.request.method).toBe('POST');
    const json = JSON.parse((req.request.body as FormData).get('json') as string);
    expect(json.concept).toBe(PRESCRIPTION_IMAGE.CONCEPT_UUID);
    expect(json.encounter).toBe('enc1');
    expect(json.person).toBe('p1');
    req.flush({ uuid: 'o9' });
    expect(out.uuid).toBe('o9');
    expect(out.fileName).toBe('rx.png');
  });

  it('upload yields null for a response without uuid', () => {
    let out: any = 'unset';
    service.upload(file('rx.png'), 'p1', 'enc1').subscribe(r => out = r);
    http.expectOne(`${environment.baseURL}/obs`).flush({});
    expect(out).toBeNull();
  });

  it('deletes by uuid and ignores an empty uuid', () => {
    service.delete('o1').subscribe();
    const req = http.expectOne(`${environment.baseURL}/obs/o1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({});
    let out: any;
    service.delete('').subscribe(r => out = r);
    expect(out).toBeFalse();
  });
});
