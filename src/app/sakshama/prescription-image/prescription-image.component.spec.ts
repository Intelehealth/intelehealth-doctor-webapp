import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of, throwError } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { environment } from 'src/environments/environment';
import { PrescriptionImageComponent } from './prescription-image.component';
import { PrescriptionImageService } from './prescription-image.service';

describe('PrescriptionImageComponent', () => {
  let fixture: ComponentFixture<PrescriptionImageComponent>;
  let component: PrescriptionImageComponent;
  let service: jasmine.SpyObj<PrescriptionImageService>;
  let toastr: jasmine.SpyObj<ToastrService>;
  let savedList: any;
  const pngFile = () => new File(['x'], 'rx.png', { type: 'image/png' });

  const create = (flag: boolean, inputs: Partial<PrescriptionImageComponent> = {}) => {
    (environment as any).featureList = flag ? ['sakshamaStudy'] : [];
    fixture = TestBed.createComponent(PrescriptionImageComponent);
    component = fixture.componentInstance;
    Object.assign(component, { patientUuid: 'p1', visitUuid: 'v1', encounterUuid: 'e1', layout: 'plain' }, inputs);
    fixture.detectChanges();
  };

  beforeEach(() => {
    savedList = (environment as any).featureList;
    service = jasmine.createSpyObj('PrescriptionImageService', ['validate', 'list', 'upload', 'delete', 'fetchBlob']);
    service.validate.and.returnValue(null);
    service.list.and.returnValue(of([]));
    service.fetchBlob.and.returnValue(of(new Blob(['x'], { type: 'image/png' })));
    toastr = jasmine.createSpyObj('ToastrService', ['success', 'error']);
    TestBed.configureTestingModule({
      declarations: [PrescriptionImageComponent],
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: PrescriptionImageService, useValue: service },
        { provide: ToastrService, useValue: toastr }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    });
  });

  afterEach(() => {
    (environment as any).featureList = savedList;
    fixture?.destroy();
  });

  it('flag off: renders nothing and never calls the API', () => {
    create(false);
    component.ngOnChanges({ patientUuid: {} as any });
    expect(service.list).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(component.canEdit).toBeFalse();
  });

  it('flag on: loads the list and shows the uploader when editable', () => {
    create(true);
    component.ngOnChanges({ patientUuid: {} as any });
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledWith('p1', 'v1');
    expect(fixture.nativeElement.querySelector('[data-test-id="inputPrescriptionImageFile"]')).toBeTruthy();
  });

  it('readonly: shows the list but no uploader or delete', () => {
    service.list.and.returnValue(of([{ uuid: 'o1', src: 's', fileName: 'a.png' }]));
    create(true, { readonly: true });
    component.ngOnChanges({ patientUuid: {} as any });
    fixture.detectChanges();
    expect(component.images.length).toBe(1);
    expect(fixture.nativeElement.querySelector('[data-test-id="inputPrescriptionImageFile"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test-id="btnDeletePrescriptionImage"]')).toBeNull();
  });

  it('cannot edit without an encounter', () => {
    create(true, { encounterUuid: '' });
    expect(component.canEdit).toBeFalse();
  });

  it('rejects an invalid file with a toast and does not select it', () => {
    create(true);
    service.validate.and.returnValue('Invalid file type');
    const input = { files: [pngFile()], value: 'x' };
    component.onFileSelected({ target: input } as any);
    expect(component.selectedFile).toBeNull();
    expect(toastr.error).toHaveBeenCalled();
  });

  it('ignores an empty or malformed file event', () => {
    create(true);
    expect(() => component.onFileSelected({ target: { files: [] } } as any)).not.toThrow();
    expect(() => component.onFileSelected({} as any)).not.toThrow();
    expect(component.selectedFile).toBeNull();
  });

  it('uploads, appends the image and clears the selection', () => {
    create(true);
    component.selectedFile = pngFile();
    service.upload.and.returnValue(of({ uuid: 'o1', src: 's', fileName: 'rx.png' }));
    component.upload();
    expect(service.upload).toHaveBeenCalledWith(jasmine.any(File), 'p1', 'e1');
    expect(component.images.length).toBe(1);
    expect(component.selectedFile).toBeNull();
    expect(component.isUploading).toBeFalse();
  });

  it('upload failure or null result keeps the list unchanged and toasts', () => {
    create(true);
    component.selectedFile = pngFile();
    service.upload.and.returnValue(throwError(() => new Error('x')));
    component.upload();
    expect(component.images.length).toBe(0);
    expect(toastr.error).toHaveBeenCalled();
    service.upload.and.returnValue(of(null));
    component.upload();
    expect(component.images.length).toBe(0);
  });

  it('does not upload when readonly', () => {
    create(true, { readonly: true });
    component.selectedFile = pngFile();
    component.upload();
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('delete removes the image; failure keeps it', () => {
    create(true);
    component.images = [{ uuid: 'o1', src: 's', fileName: 'a', url: null, failed: false }];
    service.delete.and.returnValue(throwError(() => new Error('x')));
    component.delete(component.images[0]);
    expect(component.images.length).toBe(1);
    service.delete.and.returnValue(of({}));
    component.delete(component.images[0]);
    expect(component.images.length).toBe(0);
  });

  it('marks an image failed when its body is empty or the fetch errors', () => {
    service.list.and.returnValue(of([{ uuid: 'o1', src: 's', fileName: 'a' }, { uuid: 'o2', src: 's2', fileName: 'b' }]));
    service.fetchBlob.and.callFake((src: string) => src === 's' ? of(new Blob([])) : throwError(() => new Error('x')));
    create(true);
    component.load();
    expect(component.images.every(i => i.failed && !i.url)).toBeTrue();
  });

  it('list failure does not throw', () => {
    service.list.and.returnValue(throwError(() => new Error('x')));
    create(true);
    expect(() => component.load()).not.toThrow();
  });
});
