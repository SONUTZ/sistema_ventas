from django.urls import re_path
from ventas.views import api, frontend
urlpatterns = [re_path(r'^api/(?P<path>.*)$', api), re_path(r'^(?P<path>.*)$', frontend)]
