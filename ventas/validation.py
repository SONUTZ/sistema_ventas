import re
from datetime import date

class AppError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)

def require(condition, message, status=400):
    if not condition:
        raise AppError(status, message)

def integer(value, low, high):
    return type(value) is int and low <= value <= high

def text(source, key, limit, multiline=False):
    value = source.get(key, '')
    require(isinstance(value, str) and len(value) <= limit and not re.search(r'[\x00-\x08\x0b-\x1f\x7f]' if multiline else r'[\x00-\x1f\x7f]', value), f'Campo inválido: {key}.')
    return value.strip()

def obj(value):
    require(isinstance(value, dict), 'Completa los datos del formulario.')
    return value

def empty_order():
    return dict(fulfillment='counter', **{k:'' for k in ['buyerName','buyerPhone','recipientName','recipientPhone','address','scheduledDate','scheduledTime','occasion','dedication']})

def parse_order(value):
    source = obj(value)
    require(source.get('fulfillment') in ['counter', 'pickup', 'delivery'], 'Modalidad del pedido inválida.')
    limits = dict(buyerName=100,buyerPhone=25,recipientName=100,recipientPhone=25,address=250,scheduledDate=10,scheduledTime=5,occasion=80,dedication=500)
    result = {'fulfillment':source['fulfillment'], **{key:text(source,key,limit,key=='dedication') for key,limit in limits.items()}}
    for phone in [result['buyerPhone'], result['recipientPhone']]:
        require(not phone or bool(re.fullmatch(r'\+?[0-9 ()-]+', phone)) and 6 <= len(re.sub(r'\D','',phone)) <= 15, 'Teléfono inválido: usa de 6 a 15 dígitos.')
    if result['fulfillment'] != 'counter':
        require(result['buyerName'] and result['buyerPhone'], 'Registra comprador y teléfono.')
        try:
            require(date.fromisoformat(result['scheduledDate']).isoformat() == result['scheduledDate'], 'Fecha inválida.')
        except ValueError:
            raise AppError(400, 'Fecha de entrega inválida.')
        require(bool(re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',result['scheduledTime'])), 'Hora inválida.')
    else:
        require(not result['scheduledDate'] and not result['scheduledTime'], 'Selecciona recojo o delivery para programar una fecha.')
    if result['fulfillment'] == 'delivery':
        require(result['recipientName'] and result['recipientPhone'] and result['address'], 'El delivery requiere destinatario, teléfono y dirección.')
    else:
        require(not result['address'], 'La dirección corresponde únicamente al delivery.')
    return result

def empty_billing():
    return dict(kind='ticket', identifyBuyer=False, identityKind='none', identityNumber='', customerName='', customerAddress='', customerEmail='')

def email(value):
    require(not value or bool(re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', value)), 'Correo inválido.')

def parse_billing(value):
    s = obj(value)
    require(s.get('kind') in ['ticket','boleta','factura'] and type(s.get('identifyBuyer')) is bool and s.get('identityKind') in ['none','dni','ruc','ce','passport'], 'Tipo de comprobante o identidad inválidos.')
    result = {k:s[k] for k in ['kind','identifyBuyer','identityKind']}
    result.update({k:text(s,k,n) for k,n in dict(identityNumber=15,customerName=200,customerAddress=250,customerEmail=120).items()})
    email(result['customerEmail'])
    kind, number = result['identityKind'], result['identityNumber']
    pattern = {'none':r'', 'dni':r'[0-9]{8}', 'ruc':r'[0-9]{11}', 'ce':r'[a-zA-Z0-9]{3,12}', 'passport':r'[a-zA-Z0-9]{3,12}'}[kind]
    require(re.fullmatch(pattern,number) is not None, 'Formato del documento de identidad inválido.')
    return result

def parse_issuer(value):
    s = obj(value)
    result = {k:text(s,k,n) for k,n in dict(legalName=200,tradeName=100,ruc=11,address=250,email=120,phone=25).items()}
    require(result['legalName'] and result['address'] and re.fullmatch(r'[0-9]{11}', result['ruc']), 'Completa razón social, RUC de 11 dígitos y dirección del emisor.')
    email(result['email'])
    require(not result['phone'] or re.fullmatch(r'\+?[0-9 ()-]{6,25}',result['phone']), 'Teléfono del emisor inválido.')
    return result

def validate_billing(value, total, issuer):
    if value['kind'] == 'factura':
        require(value['identityKind']=='ruc' and value['customerName'] and value['customerAddress'], 'La factura requiere RUC, razón social y dirección del cliente.')
    if value['kind']=='boleta' and (total>70000 or value['identifyBuyer'] or value['identityKind']!='none'):
        require(value['customerName'] and value['identityKind']!='none', 'Esta boleta requiere nombre y documento del comprador.')
    if value['kind']!='ticket':
        require(issuer is not None, 'El administrador debe completar los Datos del emisor.')
        parse_issuer(issuer)
